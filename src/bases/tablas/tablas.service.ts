import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { JwtPayload } from '../../auth/interfaces/jwt-payload.interface';
import { PrismaService } from '../../core/prisma/prisma.service';
import { BasesService, nombreUsuario } from '../bases.service';
import { inicioDiaLima, inicioSemanaVisible } from '../hojas';
import { VentasGateway } from '../ventas.gateway';
import {
  AccesosService,
  nivelEfectivo,
  puedeUsarTabla,
  type Nivel,
} from './accesos.service';
import { CATALOGOS_COLUMNA } from './catalogos-columna';
import {
  entradasHistorial,
  LARGO_MAXIMO,
  mismoHistorial,
  validarEtapas,
  type Columna,
  type Datos,
  type TipoColumna,
} from './columnas';
import type {
  ActualizarTablaDto,
  ColumnaDto,
  CrearTablaDto,
  GuardarFilaDto,
  ListarFilasDto,
  PermisoDto,
} from './tablas.dto';

type Tabla = { id: bigint; tipo: string; columnas: Prisma.JsonValue };

const DATOS_USUARIO = {
  id: true,
  usuario: true,
  usuario_detalle: {
    select: {
      nombres: true,
      apellidos: true,
      rol: { select: { nombre: true } },
      tipo_empleado: { select: { nombre: true } },
    },
  },
} as const;

const limpiar = (valor: string) => valor.replace(/\s+/g, ' ').trim();
const columnasDe = (tabla: Tabla) => tabla.columnas as unknown as Columna[];
const esGestor = ({ rol }: JwtPayload) =>
  rol === 'Admin' || rol === 'Supervisor';

@Injectable()
export class TablasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accesos: AccesosService,
    private readonly bases: BasesService,
    private readonly gateway: VentasGateway,
  ) {}

  // ── Plantillas ──────────────────────────────────────────────

  async listar(user: JwtPayload) {
    const tablas = await this.accesos.tablasDe(user);
    return tablas.map((t) => ({
      id: Number(t.id),
      nombre: t.nombre,
      color: t.color,
      tipo: t.tipo,
      columnas: t.columnas,
      nivel: t.nivel,
    }));
  }

  private async nombreLibre(nombre: string, excluirId?: number) {
    const limpio = limpiar(nombre);
    const repetida = await this.prisma.venta_tabla.findFirst({
      where: {
        activo: true,
        nombre: { equals: limpio, mode: 'insensitive' },
        ...(excluirId ? { id: { not: BigInt(excluirId) } } : {}),
      },
      select: { id: true },
    });
    if (repetida) {
      throw new BadRequestException(`Ya existe una tabla llamada "${limpio}"`);
    }
    return limpio;
  }

  private columnasValidas(columnas: ColumnaDto[]) {
    const limpias = columnas.map(({ id, nombre, tipo, catalogo }) => ({
      id,
      nombre: limpiar(nombre),
      tipo,
      ...(tipo === 'seleccion' ? { catalogo } : {}),
    }));
    const unicos = (valores: string[]) => new Set(valores).size;
    if (
      unicos(limpias.map((c) => c.id)) !== limpias.length ||
      unicos(limpias.map((c) => c.nombre.toLowerCase())) !== limpias.length
    ) {
      throw new BadRequestException('Hay columnas con el mismo nombre');
    }
    return limpias as unknown as Prisma.InputJsonValue;
  }

  async crear(dto: CrearTablaDto) {
    const columnas = this.columnasValidas(dto.columnas);
    const nombre = await this.nombreLibre(dto.nombre);
    const { _max } = await this.prisma.venta_tabla.aggregate({
      _max: { orden: true },
    });
    const { id } = await this.prisma.venta_tabla.create({
      data: {
        nombre,
        color: dto.color.toUpperCase(),
        columnas,
        orden: (_max.orden ?? 0) + 1,
      },
    });
    this.gateway.avisarTablas();
    return { id: Number(id) };
  }

  private async tablaActiva(id: number) {
    const tabla = await this.prisma.venta_tabla.findFirst({
      where: { id: BigInt(id), activo: true },
    });
    if (!tabla) throw new NotFoundException('Tabla no encontrada');
    return tabla;
  }

  async actualizar(id: number, dto: ActualizarTablaDto) {
    const tabla = await this.tablaActiva(id);
    if (dto.columnas && tabla.tipo !== 'personalizada') {
      throw new BadRequestException(
        `Las columnas de ${tabla.nombre} son fijas; solo puedes cambiar su nombre y color`,
      );
    }
    await this.prisma.venta_tabla.update({
      where: { id: tabla.id },
      data: {
        ...(dto.nombre !== undefined
          ? { nombre: await this.nombreLibre(dto.nombre, id) }
          : {}),
        ...(dto.color !== undefined ? { color: dto.color.toUpperCase() } : {}),
        ...(dto.columnas
          ? { columnas: this.columnasValidas(dto.columnas) }
          : {}),
        actualizado_en: new Date(),
      },
    });
    this.gateway.avisarTablas();
    return { id };
  }

  /** Solo la oculta: sus filas siguen en la base de datos. */
  async eliminar(id: number) {
    const tabla = await this.tablaActiva(id);
    if (tabla.tipo !== 'personalizada') {
      throw new BadRequestException(
        `La tabla ${tabla.nombre} no se puede eliminar`,
      );
    }
    await this.prisma.venta_tabla.update({
      where: { id: tabla.id },
      data: { activo: false, actualizado_en: new Date() },
    });
    this.gateway.avisarTablas();
    return { id, eliminado: true };
  }

  // ── Filas ───────────────────────────────────────────────────

  /** null = sin límite. Subida es compartida; en las demás, el asesor ve lo suyo y el supervisor lo de su equipo. */
  private async usuariosVisibles(tabla: Tabla, user: JwtPayload) {
    if (user.rol === 'Admin' || tabla.tipo === 'subida') return null;
    const equipo =
      user.rol === 'Supervisor'
        ? await this.bases.idsEquipoSupervisor(BigInt(user.id))
        : new Set<string>();
    return [...equipo.add(String(user.id))].map((id) => BigInt(id));
  }

  private async filaVisible(tabla: Tabla, idFila: number, user: JwtPayload) {
    const usuarios = await this.usuariosVisibles(tabla, user);
    const fila = await this.prisma.venta_tabla_fila.findFirst({
      where: {
        id: BigInt(idFila),
        id_tabla: tabla.id,
        ...(usuarios ? { id_usuario: { in: usuarios } } : {}),
        ...(user.rol !== 'Admin'
          ? { creado_en: { gte: inicioSemanaVisible() } }
          : {}),
      },
    });
    if (!fila) throw new NotFoundException('Registro no encontrado');
    return fila;
  }

  async responsables(id: number, user: JwtPayload) {
    const tabla = await this.accesos.exigirTabla(id, user, 'editar');
    const visibles = await this.usuariosVisibles(tabla, user);
    const usuarios = await this.prisma.usuario.findMany({
      where: {
        OR: [
          { id: BigInt(user.id) },
          {
            estado: 'activo',
            venta_tabla_permiso: {
              some: { id_tabla: tabla.id, nivel: { not: 'ninguno' } },
            },
            ...(visibles ? { id: { in: visibles } } : {}),
          },
        ],
      },
      select: DATOS_USUARIO,
    });
    return usuarios
      .map((u) => ({ id: Number(u.id), nombre: nombreUsuario(u) }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }

  async listarPersonas(id: number, user: JwtPayload) {
    await this.accesos.exigirTabla(id, user, 'editar');
    return this.personas();
  }

  private async personas() {
    const usuarios = await this.prisma.usuario.findMany({
      where: { estado: 'activo', usuario_detalle: { isNot: null } },
      select: DATOS_USUARIO,
    });
    return usuarios
      .map((u) => ({ id: Number(u.id), nombre: nombreUsuario(u) }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }

  async listarFilas(id: number, query: ListarFilasDto, user: JwtPayload) {
    const tabla = await this.accesos.exigirTabla(id, user, 'ver');
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const fecha = (valor: Date) =>
      Prisma.sql`${valor.toISOString()}::timestamp`;
    const condiciones = [Prisma.sql`f.id_tabla = ${tabla.id}`];

    const usuarios = await this.usuariosVisibles(tabla, user);
    if (usuarios) {
      condiciones.push(Prisma.sql`f.id_usuario IN (${Prisma.join(usuarios)})`);
    }
    if (user.rol !== 'Admin') {
      condiciones.push(
        Prisma.sql`f.creado_en >= ${fecha(inicioSemanaVisible())}`,
      );
    }
    if (query.hoja) {
      condiciones.push(
        Prisma.sql`f.creado_en >= ${fecha(inicioDiaLima(query.hoja))}`,
        Prisma.sql`f.creado_en < ${fecha(inicioDiaLima(query.hoja, 1))}`,
      );
    }
    const termino = query.search?.trim();
    if (termino) {
      const patron = `%${termino.replace(/[\\%_]/g, '\\$&')}%`;
      const ids = columnasDe(tabla).map((c) => c.id);
      condiciones.push(Prisma.sql`EXISTS (
        SELECT 1 FROM jsonb_each_text(f.datos) d
        WHERE d.key IN (${Prisma.join(ids)}) AND d.value ILIKE ${patron})`);
    }
    const where = Prisma.join(condiciones, ' AND ');

    const [[{ total }], pagina] = await Promise.all([
      this.prisma.$queryRaw<{ total: number }[]>`
        SELECT count(*)::int AS total FROM venta_tabla_fila f WHERE ${where}`,
      this.prisma.$queryRaw<{ id: bigint }[]>`
        SELECT f.id FROM venta_tabla_fila f WHERE ${where}
        ORDER BY f.creado_en DESC, f.id DESC
        LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
    ]);
    const ids = pagina.map((f) => f.id);
    const [filas, conteos] = await Promise.all([
      this.prisma.venta_tabla_fila.findMany({
        where: { id: { in: ids } },
        orderBy: [{ creado_en: 'desc' }, { id: 'desc' }],
        include: { usuario: { select: DATOS_USUARIO } },
      }),
      this.prisma.venta_tabla_historial.groupBy({
        by: ['id_fila', 'columna'],
        where: { id_fila: { in: ids } },
        _count: true,
      }),
    ]);
    const columnas = columnasDe(tabla);
    const grupos = columnas
      .filter((c) => c.tipo === 'comentario')
      .map((c) => ({ id: c.id, columnas: mismoHistorial(columnas, c) }));
    const totalHistorial = (idFila: bigint, incluidas: string[]) =>
      conteos
        .filter((c) => c.id_fila === idFila && incluidas.includes(c.columna))
        .reduce((suma, c) => suma + c._count, 0);

    return {
      total,
      page,
      limit,
      filas: filas.map((f) => ({
        id: Number(f.id),
        datos: f.datos,
        historial: Object.fromEntries(
          grupos.map((g) => [g.id, totalHistorial(f.id, g.columnas)]),
        ),
        creado_en: f.creado_en,
        usuario: { id: Number(f.id_usuario), nombre: nombreUsuario(f.usuario) },
      })),
    };
  }

  /** Cómo comprueba cada tipo de columna que el valor sea una de sus opciones. */
  private readonly esOpcion: Partial<
    Record<TipoColumna, (columna: Columna, valor: string) => Promise<boolean>>
  > = {
    seleccion: (columna, valor) => this.enCatalogo(columna, valor),
    opciones: (columna, valor) => this.enLista(columna, valor),
    estado: (columna, valor) => this.enLista(columna, valor),
    usuario: async (_, valor) =>
      (await this.personas()).some((p) => p.nombre === valor),
  };

  private enLista(columna: Columna, valor: string) {
    return Promise.resolve(!!columna.opciones?.some((o) => o.nombre === valor));
  }

  private async enCatalogo(columna: Columna, nombre: string) {
    const modelo = CATALOGOS_COLUMNA[columna.catalogo ?? ''];
    const delegado = (
      this.prisma as unknown as Record<
        string,
        { count(args: unknown): Promise<number> }
      >
    )[modelo];
    return (await delegado.count({ where: { nombre, activo: true } })) > 0;
  }

  /** Devuelve solo los campos enviados, ya limpios. */
  private async validarDatos(
    columnas: Columna[],
    datos: Record<string, unknown>,
    previos: Datos,
  ) {
    const cambios: Datos = {};
    for (const columna of columnas) {
      const valor = datos[columna.id];
      if (valor === undefined) continue;
      if (valor !== null && typeof valor !== 'string') {
        throw new BadRequestException(`"${columna.nombre}" no es válido`);
      }
      const texto = typeof valor === 'string' ? valor.trim() : '';
      const maximo = LARGO_MAXIMO[columna.tipo];
      if (texto.length > maximo) {
        throw new BadRequestException(
          `"${columna.nombre}" admite hasta ${maximo} caracteres`,
        );
      }
      const esOpcion = this.esOpcion[columna.tipo];
      if (
        esOpcion &&
        texto &&
        texto !== previos[columna.id] &&
        !(await esOpcion(columna, texto))
      ) {
        throw new BadRequestException(
          `"${texto}" no es una opción de "${columna.nombre}"`,
        );
      }
      cambios[columna.id] = texto;
    }
    const resultado = { ...previos, ...cambios };
    if (!columnas.some((c) => resultado[c.id])) {
      throw new BadRequestException('Completa al menos un campo');
    }
    validarEtapas(columnas, resultado);
    return cambios;
  }

  private async validarResponsable(
    idTabla: number,
    actual: number,
    idUsuario: number,
    user: JwtPayload,
  ) {
    if (idUsuario === actual) return;
    if (!esGestor(user)) {
      throw new ForbiddenException(
        'No puedes asignar registros a otra persona',
      );
    }
    // Incluye siempre a quien consulta.
    const permitidos = await this.responsables(idTabla, user);
    if (!permitidos.some((p) => p.id === idUsuario)) {
      throw new BadRequestException('Esa persona no tiene acceso a la tabla');
    }
  }

  async historial(
    id: number,
    idFila: number,
    idColumna: string,
    user: JwtPayload,
  ) {
    const tabla = await this.accesos.exigirTabla(id, user, 'ver');
    const fila = await this.filaVisible(tabla, idFila, user);
    const columnas = columnasDe(tabla);
    const columna = columnas.find((c) => c.id === idColumna);
    if (!columna) throw new NotFoundException('Columna no encontrada');
    const entradas = await this.prisma.venta_tabla_historial.findMany({
      where: {
        id_fila: fila.id,
        columna: { in: mismoHistorial(columnas, columna) },
      },
      orderBy: [{ creado_en: 'desc' }, { id: 'desc' }],
      include: { usuario: { select: DATOS_USUARIO } },
    });
    return entradas.map((e) => {
      const persona = e.usuario && this.persona(e.usuario);
      return {
        id: Number(e.id),
        texto: e.texto,
        creado_en: e.creado_en,
        autor: e.usuario ? nombreUsuario(e.usuario) : 'Autor no registrado',
        rol: persona ? (persona.cargo ?? persona.rol) : null,
      };
    });
  }

  async crearFila(id: number, dto: GuardarFilaDto, user: JwtPayload) {
    const tabla = await this.accesos.exigirTabla(id, user, 'editar');
    const datos = await this.validarDatos(columnasDe(tabla), dto.datos, {});
    const responsable = dto.id_usuario ?? user.id;
    await this.validarResponsable(id, user.id, responsable, user);
    const fila = await this.prisma.venta_tabla_fila.create({
      data: {
        id_tabla: tabla.id,
        id_usuario: BigInt(responsable),
        datos,
        historial: {
          create: entradasHistorial(columnasDe(tabla), {}, datos).map((e) => ({
            ...e,
            id_usuario: BigInt(user.id),
          })),
        },
      },
    });
    this.gateway.avisarFilas(id);
    return { id: Number(fila.id) };
  }

  async editarFila(
    id: number,
    idFila: number,
    dto: GuardarFilaDto,
    user: JwtPayload,
  ) {
    const tabla = await this.accesos.exigirTabla(id, user, 'editar');
    const fila = await this.filaVisible(tabla, idFila, user);
    const cambios = await this.validarDatos(
      columnasDe(tabla),
      dto.datos,
      fila.datos as Datos,
    );
    const actual = Number(fila.id_usuario);
    const responsable = dto.id_usuario ?? actual;
    await this.validarResponsable(id, actual, responsable, user);
    // Se combina en la base de datos para no pisar lo que otra persona guarde a la vez.
    await this.prisma.$transaction([
      this.prisma.$executeRaw`
        UPDATE venta_tabla_fila
        SET datos = datos || ${JSON.stringify(cambios)}::jsonb,
            id_usuario = ${BigInt(responsable)},
            actualizado_en = ${new Date().toISOString()}::timestamp
        WHERE id = ${fila.id}`,
      this.prisma.venta_tabla_historial.createMany({
        data: entradasHistorial(
          columnasDe(tabla),
          fila.datos as Datos,
          cambios,
        ).map((e) => ({
          ...e,
          id_fila: fila.id,
          id_usuario: BigInt(user.id),
        })),
      }),
    ]);
    this.gateway.avisarFilas(id);
    return { id: idFila };
  }

  async eliminarFila(id: number, idFila: number, user: JwtPayload) {
    const tabla = await this.accesos.exigirTabla(id, user, 'editar');
    const fila = await this.filaVisible(tabla, idFila, user);
    if (!esGestor(user) && Number(fila.id_usuario) !== user.id) {
      throw new ForbiddenException(
        'Solo puedes eliminar tus propios registros',
      );
    }
    await this.prisma.venta_tabla_fila.delete({ where: { id: fila.id } });
    this.gateway.avisarFilas(id);
    return { id: idFila, eliminado: true };
  }

  // ── Permisos ────────────────────────────────────────────────

  async listarPermisos() {
    const [tablas, usuarios] = await Promise.all([
      this.prisma.venta_tabla.findMany({
        where: { activo: true },
        orderBy: [{ orden: 'asc' }, { id: 'asc' }],
        select: { id: true, tipo: true },
      }),
      this.prisma.usuario.findMany({
        where: {
          estado: 'activo',
          usuario_detalle: {
            rol: { nombre: { not: 'Admin' } },
          },
        },
        select: { ...DATOS_USUARIO, venta_tabla_permiso: true },
      }),
    ]);
    return usuarios
      .map((u) => {
        const persona = this.persona(u);
        const guardados = new Map(
          u.venta_tabla_permiso.map((p) => [p.id_tabla, p.nivel]),
        );
        return {
          id: Number(u.id),
          nombre: nombreUsuario(u),
          rol: persona.rol,
          cargo: persona.cargo,
          // null = esa persona no puede usar la tabla
          niveles: Object.fromEntries(
            tablas.map((t): [string, Nivel | null] => [
              t.id.toString(),
              puedeUsarTabla(t.tipo, persona)
                ? nivelEfectivo(t.tipo, persona, guardados.get(t.id))
                : null,
            ]),
          ),
        };
      })
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }

  private persona(u: {
    usuario_detalle: {
      rol: { nombre: string };
      tipo_empleado: { nombre: string } | null;
    } | null;
  }) {
    return {
      rol: u.usuario_detalle?.rol.nombre ?? '',
      cargo: u.usuario_detalle?.tipo_empleado?.nombre ?? null,
    };
  }

  async guardarPermiso({ id_tabla, id_usuario, nivel }: PermisoDto) {
    const tabla = await this.tablaActiva(id_tabla);
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: BigInt(id_usuario) },
      select: DATOS_USUARIO,
    });
    if (!usuario) throw new NotFoundException('Empleado no encontrado');
    if (!puedeUsarTabla(tabla.tipo, this.persona(usuario))) {
      throw new BadRequestException('Esta persona no puede usar esa tabla');
    }
    const clave = { id_tabla: tabla.id, id_usuario: usuario.id };
    await this.prisma.venta_tabla_permiso.upsert({
      where: { id_tabla_id_usuario: clave },
      create: { ...clave, nivel },
      update: { nivel, actualizado_en: new Date() },
    });
    this.gateway.avisarTablas();
    return { id_tabla, id_usuario, nivel };
  }
}
