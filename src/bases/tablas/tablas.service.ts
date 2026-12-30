import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { JwtPayload } from '../../auth/interfaces/jwt-payload.interface';
import { PrismaService } from '../../core/prisma/prisma.service';
import { nombreUsuario } from '../nombre-usuario';
import { aHistorial, autoria, textoCambio } from '../historial';
import { inicioDiaLima, inicioSemanaVisible } from '../hojas';
import { VentasGateway } from '../ventas.gateway';
import {
  AccesosService,
  alcanza,
  DATOS_PERSONA,
  esTablaGeneral,
  nivelEfectivo,
  persona,
  puedeUsarTabla,
  seccionesDe,
  type Accesos,
} from './accesos.service';
import { CATALOGOS_COLUMNA } from './catalogos-columna';
import {
  entradasHistorial,
  entradasTimeline,
  LARGO_MAXIMO,
  mismoHistorial,
  validarEtapas,
  type Columna,
  type Datos,
  type TipoColumna,
} from './columnas';
import type { GuardarFilaDto, ListarFilasDto, PermisoDto } from './tablas.dto';

type Tabla = {
  id: bigint;
  id_plantilla: bigint;
  id_responsable: bigint | null;
  plantilla: { tipo: string; columnas: Prisma.JsonValue };
  accesos: Accesos;
};

const columnasDe = (tabla: Tabla) =>
  tabla.plantilla.columnas as unknown as Columna[];
const esSubida = (tabla: Tabla) => tabla.plantilla.tipo === 'subida';
const esGeneral = (tabla: Tabla) =>
  esTablaGeneral(tabla.plantilla.tipo, tabla.id_responsable);
const filasDe = (tabla: Tabla) =>
  esGeneral(tabla)
    ? { tabla: { id_plantilla: tabla.id_plantilla } }
    : { id_tabla: tabla.id };
const entradasDe = (tabla: Tabla, previos: Datos, cambios: Datos) =>
  (esSubida(tabla) ? entradasTimeline : entradasHistorial)(
    columnasDe(tabla),
    previos,
    cambios,
  );
const esGestor = ({ rol }: JwtPayload) =>
  rol === 'Admin' || rol === 'Supervisor';

@Injectable()
export class TablasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accesos: AccesosService,
    private readonly gateway: VentasGateway,
  ) {}

  async listar(user: JwtPayload) {
    const tablas = await this.accesos.tablasDe(user);
    return tablas.map(({ plantilla, responsable, ...t }) => ({
      id: Number(t.id),
      nombre: t.nombre,
      color: plantilla.color,
      tipo: plantilla.tipo,
      columnas: plantilla.columnas,
      plantilla: { id: Number(plantilla.id), nombre: plantilla.nombre },
      responsable: responsable && {
        id: Number(responsable.id),
        nombre: nombreUsuario(responsable),
      },
      accesos: t.accesos,
    }));
  }

  // ── Filas ───────────────────────────────────────────────────

  private async usuariosVisibles(tabla: Tabla, user: JwtPayload) {
    if (!alcanza(tabla.accesos.general, 'ver')) return [BigInt(user.id)];
    const sinLimite =
      user.rol === 'Admin' ||
      tabla.plantilla.tipo === 'subida' ||
      tabla.id_responsable !== null;
    if (sinLimite) return null;
    const equipo =
      user.rol === 'Supervisor'
        ? await this.accesos.idsEquipo(BigInt(user.id))
        : new Set<string>();
    return [...equipo.add(String(user.id))].map((id) => BigInt(id));
  }

  private limitaSemana(tabla: Tabla, user: JwtPayload) {
    return user.rol !== 'Admin' && alcanza(tabla.accesos.general, 'ver');
  }

  private async filaVisible(tabla: Tabla, idFila: number, user: JwtPayload) {
    const usuarios = await this.usuariosVisibles(tabla, user);
    const fila = await this.prisma.venta_tabla_fila.findFirst({
      where: {
        id: BigInt(idFila),
        ...filasDe(tabla),
        ...(usuarios ? { id_usuario: { in: usuarios } } : {}),
        ...(this.limitaSemana(tabla, user)
          ? { creado_en: { gte: inicioSemanaVisible() } }
          : {}),
      },
    });
    if (!fila) throw new NotFoundException('Registro no encontrado');
    return fila;
  }

  async responsables(id: number, user: JwtPayload) {
    const tabla = await this.accesos.exigirTabla(id, user, 'editar');
    if (esGeneral(tabla)) {
      return this.personas((p) => puedeUsarTabla('subida', p));
    }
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
      select: DATOS_PERSONA,
    });
    return usuarios
      .map((u) => ({ id: Number(u.id), nombre: nombreUsuario(u) }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }

  async listarPersonas(id: number, user: JwtPayload) {
    await this.accesos.exigirTabla(id, user, 'editar');
    return this.personas();
  }

  private async personas(
    incluye: (p: ReturnType<typeof persona>) => boolean = () => true,
  ) {
    const usuarios = await this.prisma.usuario.findMany({
      where: { estado: 'activo', usuario_detalle: { isNot: null } },
      select: DATOS_PERSONA,
    });
    return usuarios
      .filter((u) => incluye(persona(u)))
      .map((u) => ({ id: Number(u.id), nombre: nombreUsuario(u) }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }

  async listarFilas(id: number, query: ListarFilasDto, user: JwtPayload) {
    const tabla = await this.accesos.exigirTabla(id, user, 'registrar');
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const fecha = (valor: Date) =>
      Prisma.sql`${valor.toISOString()}::timestamp`;
    const condiciones = [
      esGeneral(tabla)
        ? Prisma.sql`f.id_tabla IN (SELECT t.id FROM venta_tabla t WHERE t.id_plantilla = ${tabla.id_plantilla})`
        : Prisma.sql`f.id_tabla = ${tabla.id}`,
    ];

    const usuarios = await this.usuariosVisibles(tabla, user);
    if (usuarios) {
      condiciones.push(Prisma.sql`f.id_usuario IN (${Prisma.join(usuarios)})`);
    }
    if (this.limitaSemana(tabla, user)) {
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
        include: { usuario: { select: DATOS_PERSONA } },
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
    idColumna: string | null,
    user: JwtPayload,
  ) {
    const tabla = await this.accesos.exigirTabla(id, user, 'registrar');
    const fila = await this.filaVisible(tabla, idFila, user);
    const columnas = columnasDe(tabla);
    const columna = columnas.find((c) => c.id === idColumna);
    if (idColumna ? !columna : !esSubida(tabla)) {
      throw new NotFoundException('Historial no encontrado');
    }
    const entradas = await this.prisma.venta_tabla_historial.findMany({
      where: {
        id_fila: fila.id,
        ...(columna
          ? { columna: { in: mismoHistorial(columnas, columna) } }
          : {}),
      },
      orderBy: [{ creado_en: 'desc' }, { id: 'desc' }],
      include: { usuario: { select: DATOS_PERSONA } },
    });
    return entradas.map((e) => aHistorial(e, user));
  }

  async crearFila(id: number, dto: GuardarFilaDto, user: JwtPayload) {
    const tabla = await this.accesos.exigirTabla(id, user, 'registrar');
    const columnas = columnasDe(tabla);
    const permitidas = alcanza(tabla.accesos.general, 'editar')
      ? columnas
      : columnas.filter((c) => !c.etapa || c.etapa === 'Registro');
    const datos = await this.validarDatos(permitidas, dto.datos, {});
    const porDefecto = Number(tabla.id_responsable ?? user.id);
    const responsable = tabla.id_responsable
      ? porDefecto
      : (dto.id_usuario ?? porDefecto);
    await this.validarResponsable(id, porDefecto, responsable, user);
    const fila = await this.prisma.venta_tabla_fila.create({
      data: {
        id_tabla: esGeneral(tabla)
          ? await this.tablaPropia(tabla, responsable)
          : tabla.id,
        id_usuario: BigInt(responsable),
        datos,
        historial: {
          create: (esSubida(tabla)
            ? [{ columna: '_registro', texto: 'Registro creado' }]
            : entradasDe(tabla, {}, datos)
          ).map((e) => ({ ...e, ...autoria(user) })),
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
    const entradas = entradasDe(tabla, fila.datos as Datos, cambios);
    let destino = fila.id_tabla;
    if (responsable !== actual && esSubida(tabla)) {
      entradas.push(await this.cambioResponsable(actual, responsable));
      destino = await this.tablaPropia(tabla, responsable);
    }
    // Se combina en la base de datos para no pisar lo que otra persona guarde a la vez.
    await this.prisma.$transaction([
      this.prisma.$executeRaw`
        UPDATE venta_tabla_fila
        SET datos = datos || ${JSON.stringify(cambios)}::jsonb,
            id_usuario = ${BigInt(responsable)},
            id_tabla = ${destino},
            actualizado_en = ${new Date().toISOString()}::timestamp
        WHERE id = ${fila.id}`,
      this.prisma.venta_tabla_historial.createMany({
        data: entradas.map((e) => ({
          ...e,
          id_fila: fila.id,
          ...autoria(user),
        })),
      }),
    ]);
    this.gateway.avisarFilas(id);
    return { id: idFila };
  }

  private async tablaPropia(tabla: Tabla, idUsuario: number) {
    const propia = await this.prisma.venta_tabla.findFirst({
      where: {
        id_plantilla: tabla.id_plantilla,
        id_responsable: BigInt(idUsuario),
        activo: true,
      },
      select: { id: true },
    });
    return propia?.id ?? tabla.id;
  }

  private async cambioResponsable(anterior: number, nuevo: number) {
    const usuarios = await this.prisma.usuario.findMany({
      where: { id: { in: [BigInt(anterior), BigInt(nuevo)] } },
      select: DATOS_PERSONA,
    });
    const nombre = (id: number) => {
      const usuario = usuarios.find((u) => Number(u.id) === id);
      return usuario ? nombreUsuario(usuario) : '—';
    };
    return {
      columna: '_usuario',
      texto: textoCambio('Teleoperador', nombre(anterior), nombre(nuevo)),
    };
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

  private async tablaActiva(id: number) {
    const tabla = await this.prisma.venta_tabla.findFirst({
      where: { id: BigInt(id), activo: true },
      include: { plantilla: { select: { tipo: true } } },
    });
    if (!tabla) throw new NotFoundException('Tabla no encontrada');
    return tabla;
  }

  async listarPermisos(id: number) {
    const tabla = await this.tablaActiva(id);
    const { tipo } = tabla.plantilla;
    const usuarios = await this.prisma.usuario.findMany({
      where: {
        estado: 'activo',
        usuario_detalle: { rol: { nombre: { not: 'Admin' } } },
      },
      select: {
        ...DATOS_PERSONA,
        venta_tabla_permiso: { where: { id_tabla: tabla.id } },
      },
    });
    const equipos = new Map<string, Set<string>>();
    for (const u of usuarios) {
      if (persona(u).rol === 'Supervisor') {
        equipos.set(String(u.id), await this.accesos.idsEquipo(u.id));
      }
    }
    return usuarios
      .filter((u) => puedeUsarTabla(tipo, persona(u)))
      .map((u) => ({
        id: Number(u.id),
        nombre: nombreUsuario(u),
        cargo: persona(u).cargo ?? persona(u).rol,
        responsable: u.id === tabla.id_responsable,
        seguimientos:
          u.venta_tabla_permiso.find((p) => p.seccion === 'canceladas')
            ?.seguimientos ?? [],
        niveles: Object.fromEntries<string>(
          seccionesDe(tipo).map((seccion) => [
            seccion,
            nivelEfectivo(tipo, persona(u), {
              guardado: u.venta_tabla_permiso.find((p) => p.seccion === seccion)
                ?.nivel,
              esResponsable: u.id === tabla.id_responsable,
              esDeSuEquipo: equipos
                .get(String(u.id))
                ?.has(String(tabla.id_responsable)),
            }),
          ]),
        ),
      }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }

  async guardarPermiso(id: number, dto: PermisoDto) {
    const { id_usuario, seccion, nivel } = dto;
    const tabla = await this.tablaActiva(id);
    const { tipo } = tabla.plantilla;
    if (!seccionesDe(tipo).includes(seccion)) {
      throw new BadRequestException('Esa tabla no tiene esa sección');
    }
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: BigInt(id_usuario) },
      select: DATOS_PERSONA,
    });
    if (!usuario) throw new NotFoundException('Empleado no encontrado');
    if (!puedeUsarTabla(tipo, persona(usuario))) {
      throw new BadRequestException('Esta persona no puede usar esa tabla');
    }
    const clave = { id_tabla: tabla.id, id_usuario: usuario.id, seccion };
    if (tipo === 'subida' && nivel === 'ver') {
      throw new BadRequestException('En Subida solo se puede editar u ocultar');
    }
    if (nivel === 'registrar') {
      if (tipo !== 'subida' || usuario.id !== tabla.id_responsable) {
        throw new BadRequestException('Esa tabla no admite ese permiso');
      }
      await this.prisma.venta_tabla_permiso.deleteMany({ where: clave });
      this.gateway.avisarTablas();
      return { id_usuario, seccion, nivel, seguimientos: [] };
    }
    const seguimientos =
      seccion === 'canceladas' && nivel !== 'ninguno'
        ? [...new Set(dto.seguimientos ?? [])]
        : [];
    await this.prisma.venta_tabla_permiso.upsert({
      where: { id_tabla_id_usuario_seccion: clave },
      create: { ...clave, nivel, seguimientos },
      update: { nivel, seguimientos, actualizado_en: new Date() },
    });
    this.gateway.avisarTablas();
    this.gateway.avisarCambio();
    return { id_usuario, seccion, nivel, seguimientos };
  }
}
