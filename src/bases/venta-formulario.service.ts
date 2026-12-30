import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { PrismaService } from '../core/prisma/prisma.service';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { BasesService } from './bases.service';
import { autoria, textoCambio } from './historial';
import { nombreUsuario } from './nombre-usuario';
import { AccesosService } from './tablas/accesos.service';
import { esCargoAsesor } from './cargos';
import { VentasGateway } from './ventas.gateway';
import { GuardarVentaFormularioDto } from './dto/venta-formulario.dto';

const DATOS_USUARIO = {
  id: true,
  usuario: true,
  estado: true,
  usuario_detalle: {
    select: {
      nombres: true,
      apellidos: true,
      tipo_empleado: { select: { nombre: true } },
    },
  },
} as const;

type Opcion = { id: number; nombre: string };
type ModeloCatalogo =
  | 'venta_tipo_cliente'
  | 'venta_tipo_documento'
  | 'venta_entidad_bancaria'
  | 'venta_provincia';

function aFecha(valor: string) {
  return new Date(`${valor}T00:00:00.000Z`);
}

function aTexto(fecha: Date) {
  return fecha.toISOString().slice(0, 10);
}

const textoSeguimiento = (anterior?: string, nuevo?: string) =>
  `Estado: ${anterior ?? 'SIN ESTADO'} → ${nuevo ?? 'SIN ESTADO'}`;

const CAMPOS_HISTORIAL = {
  dni: 'DNI',
  nombre: 'Nombre cliente',
  numero: 'Contacto cliente',
  operador: 'Operador donante',
  supervisor: 'Supervisor',
  agente: 'Agente',
  nombre_comercial: 'Nombre comercial',
  codigo_asesor: 'Código de asesor',
  fecha_recupero: 'Fecha de recupero',
  tipo_cliente: 'Tipo de cliente',
  tipo_documento: 'Tipo de documento',
  fecha_nacimiento: 'Fecha de nacimiento',
  email: 'Email',
  entidad_bancaria: 'Entidad bancaria',
  cuenta: 'Cuenta',
  direccion: 'Dirección',
  provincia: 'Provincia',
  localidad: 'Localidad',
  movil_contacto_2: 'Móvil de contacto 2',
  cambio_titularidad_nombre: 'Cambio de titularidad',
};

@Injectable()
export class VentaFormularioService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bases: BasesService,
    private readonly accesos: AccesosService,
    private readonly gateway: VentasGateway,
  ) {}

  private async equiposDe(idEmpleado: bigint) {
    const propios = await this.prisma.equipo_miembro.findMany({
      where: { id_empleado: idEmpleado },
      select: { id_equipo: true },
    });
    const ids = propios.map((e) => e.id_equipo);
    if (ids.length === 0) return [] as bigint[];

    const fusionados = await this.prisma.grupo_fusionado_equipo.findMany({
      where: {
        grupo_fusionado: {
          grupo_fusionado_equipo: { some: { id_equipo: { in: ids } } },
        },
      },
      select: { id_equipo: true },
    });
    return [...new Set([...ids, ...fusionados.map((f) => f.id_equipo)])];
  }

  private async personas(user: JwtPayload) {
    let idsSupervisores: bigint[] | null = null;
    let idsAgentes: bigint[] | null = null;

    if (user.rol === 'Supervisor') {
      idsSupervisores = [BigInt(user.id)];
      idsAgentes = [...(await this.accesos.idsEquipo(BigInt(user.id)))].map(
        (id) => BigInt(id),
      );
    } else if (user.rol !== 'Admin') {
      const equipos = await this.equiposDe(BigInt(user.id));
      const filas = equipos.length
        ? await this.prisma.equipo.findMany({
            where: { id: { in: equipos } },
            select: { supervisor_id: true },
          })
        : [];
      const fusion = equipos.length
        ? await this.prisma.grupo_fusionado_equipo.findMany({
            where: { id_equipo: { in: equipos } },
            select: { supervisor_id: true },
          })
        : [];
      idsSupervisores = [
        ...new Set(
          [...filas, ...fusion]
            .map((f) => f.supervisor_id)
            .filter((id): id is bigint => id !== null)
            .map((id) => id.toString()),
        ),
      ].map((id) => BigInt(id));

      const miembros = equipos.length
        ? await this.prisma.equipo_miembro.findMany({
            where: { id_equipo: { in: equipos } },
            select: { id_empleado: true },
          })
        : [];
      idsAgentes = [
        ...new Set([
          user.id.toString(),
          ...miembros.map((m) => m.id_empleado.toString()),
        ]),
      ].map((id) => BigInt(id));
    }

    const supervisores = await this.prisma.usuario.findMany({
      where: {
        estado: 'activo',
        ...(idsSupervisores
          ? { id: { in: idsSupervisores } }
          : { usuario_detalle: { rol: { nombre: 'Supervisor' } } }),
      },
      select: DATOS_USUARIO,
    });
    const candidatos = await this.prisma.usuario.findMany({
      where: {
        estado: 'activo',
        ...(idsAgentes ? { id: { in: idsAgentes } } : {}),
      },
      select: DATOS_USUARIO,
    });
    const agentes = candidatos.filter(
      (u) =>
        u.id === BigInt(user.id) ||
        esCargoAsesor(u.usuario_detalle?.tipo_empleado?.nombre),
    );

    const mapear = (lista: typeof supervisores): Opcion[] =>
      lista
        .map((u) => ({ id: Number(u.id), nombre: nombreUsuario(u) }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    return { supervisores: mapear(supervisores), agentes: mapear(agentes) };
  }

  private async catalogos() {
    const consulta = {
      where: { activo: true },
      select: { id: true, nombre: true },
      orderBy: { nombre: 'asc' as const },
    };
    const [tiposCliente, tiposDocumento, entidades, provincias] =
      await Promise.all([
        this.prisma.venta_tipo_cliente.findMany(consulta),
        this.prisma.venta_tipo_documento.findMany(consulta),
        this.prisma.venta_entidad_bancaria.findMany(consulta),
        this.prisma.venta_provincia.findMany(consulta),
      ]);
    const aOpciones = (l: { id: bigint; nombre: string }[]): Opcion[] =>
      l.map((i) => ({ id: Number(i.id), nombre: i.nombre }));
    return {
      tipos_cliente: aOpciones(tiposCliente),
      tipos_documento: aOpciones(tiposDocumento),
      entidades_bancarias: aOpciones(entidades),
      provincias: aOpciones(provincias),
    };
  }

  async opciones(user: JwtPayload) {
    const [personas, catalogos] = await Promise.all([
      this.personas(user),
      this.catalogos(),
    ]);
    return { ...personas, ...catalogos };
  }

  async obtener(idRegistro: number, user: JwtPayload) {
    const id = await this.bases.registroVisible(idRegistro, user, 'ver');
    const registro = await this.prisma.base_registro.findUniqueOrThrow({
      where: { id },
      select: {
        dni: true,
        nombre: true,
        numero: true,
        operador: true,
        id_estado: true,
        id_asesor: true,
        formulario: {
          include: {
            supervisor: { select: DATOS_USUARIO },
            agente: { select: DATOS_USUARIO },
            tipo_cliente: true,
            tipo_documento: true,
            entidad_bancaria: true,
            provincia: true,
          },
        },
      },
    });

    const f = registro.formulario;
    return {
      id: Number(id),
      id_estado:
        registro.id_estado === null ? null : Number(registro.id_estado),
      base: {
        dni: registro.dni,
        nombre: registro.nombre,
        numero: registro.numero,
        operador: registro.operador,
        id_asesor: Number(registro.id_asesor),
      },
      formulario: f
        ? {
            id_supervisor: Number(f.id_supervisor),
            supervisor: nombreUsuario(f.supervisor),
            id_agente: Number(f.id_agente),
            agente: nombreUsuario(f.agente),
            nombre_comercial: f.nombre_comercial,
            codigo_asesor: f.codigo_asesor,
            fecha_recupero: aTexto(f.fecha_recupero),
            id_tipo_cliente: Number(f.id_tipo_cliente),
            tipo_cliente: f.tipo_cliente.nombre,
            id_tipo_documento: Number(f.id_tipo_documento),
            tipo_documento: f.tipo_documento.nombre,
            nro_documento: registro.dni ?? '',
            nombre_cliente: registro.nombre ?? '',
            fecha_nacimiento: aTexto(f.fecha_nacimiento),
            email: f.email,
            movil_contacto: registro.numero,
            id_entidad_bancaria:
              f.id_entidad_bancaria === null
                ? null
                : Number(f.id_entidad_bancaria),
            entidad_bancaria: f.entidad_bancaria?.nombre ?? null,
            cuenta: f.cuenta,
            direccion: f.direccion,
            id_provincia: Number(f.id_provincia),
            provincia: f.provincia.nombre,
            localidad: f.localidad,
            movil_contacto_2: f.movil_contacto_2,
            cambio_titularidad_nombre: f.cambio_titularidad_nombre,
            seguimiento:
              f.id_seguimiento === null ? null : Number(f.id_seguimiento),
          }
        : null,
    };
  }

  private async validarCatalogo(
    modelo: ModeloCatalogo,
    valor: number,
    guardado: bigint | null | undefined,
    etiqueta: string,
  ) {
    if (
      guardado !== null &&
      guardado !== undefined &&
      Number(guardado) === valor
    ) {
      return;
    }
    const delegado = this.prisma[modelo] as unknown as {
      count(args: unknown): Promise<number>;
    };
    const total = await delegado.count({
      where: { id: BigInt(valor), activo: true },
    });
    if (total === 0) throw new BadRequestException(`${etiqueta} no válido`);
  }

  async guardar(
    idRegistro: number,
    dto: GuardarVentaFormularioDto,
    user: JwtPayload,
  ) {
    const id = await this.bases.registroVisible(idRegistro, user, 'editar');
    const previo = await this.prisma.venta_formulario.findUnique({
      where: { id_registro: id },
    });
    const antes = await this.obtener(idRegistro, user);

    const { supervisores, agentes } = await this.personas(user);
    const permitido = (lista: Opcion[], valor: number, guardado?: bigint) =>
      lista.some((o) => o.id === valor) ||
      (guardado !== undefined && Number(guardado) === valor);
    if (!permitido(supervisores, dto.id_supervisor, previo?.id_supervisor)) {
      throw new ForbiddenException('Supervisor no permitido');
    }
    if (!permitido(agentes, dto.id_agente, previo?.id_agente)) {
      throw new ForbiddenException('Agente no permitido');
    }

    await this.validarCatalogo(
      'venta_tipo_cliente',
      dto.id_tipo_cliente,
      previo?.id_tipo_cliente,
      'Tipo de cliente',
    );
    await this.validarCatalogo(
      'venta_tipo_documento',
      dto.id_tipo_documento,
      previo?.id_tipo_documento,
      'Tipo de documento',
    );
    await this.validarCatalogo(
      'venta_provincia',
      dto.id_provincia,
      previo?.id_provincia,
      'Provincia',
    );
    if (dto.id_entidad_bancaria) {
      await this.validarCatalogo(
        'venta_entidad_bancaria',
        dto.id_entidad_bancaria,
        previo?.id_entidad_bancaria,
        'Entidad bancaria',
      );
    }

    const actual = await this.prisma.base_registro.findUniqueOrThrow({
      where: { id },
      select: { id_estado: true },
    });
    const cambiaEstado =
      dto.id_estado !== undefined &&
      (actual.id_estado === null ? null : Number(actual.id_estado)) !==
        dto.id_estado;
    if (cambiaEstado) {
      await this.bases.editarRegistro(
        idRegistro,
        dto.id_estado as number,
        undefined,
        user,
      );
    }

    const datos = {
      id_supervisor: BigInt(dto.id_supervisor),
      id_agente: BigInt(dto.id_agente),
      nombre_comercial: dto.nombre_comercial,
      codigo_asesor: dto.codigo_asesor,
      fecha_recupero: aFecha(dto.fecha_recupero),
      id_tipo_cliente: BigInt(dto.id_tipo_cliente),
      id_tipo_documento: BigInt(dto.id_tipo_documento),
      fecha_nacimiento: aFecha(dto.fecha_nacimiento),
      email: dto.email ?? null,
      id_entidad_bancaria: dto.id_entidad_bancaria
        ? BigInt(dto.id_entidad_bancaria)
        : null,
      cuenta: dto.cuenta ?? null,
      direccion: dto.direccion,
      id_provincia: BigInt(dto.id_provincia),
      localidad: dto.localidad,
      movil_contacto_2: dto.movil_contacto_2 ?? null,
      cambio_titularidad_nombre: dto.cambio_titularidad_nombre ?? null,
      actualizado_en: new Date(),
    };
    const anterior = previo?.id_seguimiento ?? null;
    const cambio =
      dto.seguimiento === undefined
        ? null
        : await this.cambioSeguimiento(anterior, dto.seguimiento);
    if (cambio) Object.assign(datos, { id_seguimiento: cambio.id });

    try {
      await this.prisma.$transaction([
        this.prisma.base_registro.update({
          where: { id },
          data: {
            dni: dto.nro_documento,
            nombre: dto.nombre_cliente,
            numero: dto.movil_contacto,
            operador: dto.operador_donante,
            actualizado_en: new Date(),
          },
        }),
        this.prisma.venta_formulario.upsert({
          where: { id_registro: id },
          create: { id_registro: id, ...datos },
          update: datos,
        }),
        ...(cambio
          ? [
              this.prisma.base_historial.create({
                data: {
                  id_registro: id,
                  campo: 'seguimiento',
                  texto: cambio.texto,
                  ...autoria(user),
                },
              }),
              this.prisma.base_comentario.create({
                data: {
                  id_registro: id,
                  id_usuario: BigInt(user.id),
                  texto: cambio.texto,
                },
              }),
            ]
          : []),
      ]);
    } catch (error) {
      if ((error as { code?: string })?.code === 'P2002') {
        throw new ConflictException(
          'Ya existe otro registro con ese número de móvil',
        );
      }
      throw error;
    }
    await this.registrarCambios(id, antes, user);
    this.gateway.avisarCambio();

    return {
      id: Number(id),
      id_estado: dto.id_estado,
      seguimiento:
        dto.seguimiento !== undefined
          ? dto.seguimiento
          : anterior === null
            ? null
            : Number(anterior),
      dni: dto.nro_documento,
      nombre: dto.nombre_cliente,
      numero: dto.movil_contacto,
      operador: dto.operador_donante,
    };
  }

  private async registrarCambios(
    id: bigint,
    antes: Awaited<ReturnType<VentaFormularioService['obtener']>>,
    user: JwtPayload,
  ) {
    const despues = await this.obtener(Number(id), user);
    const plano = (r: typeof antes): Record<string, unknown> => ({
      ...r.formulario,
      ...r.base,
    });
    const [previo, nuevo] = [plano(antes), plano(despues)];
    const texto = (valor: unknown) => (typeof valor === 'string' ? valor : '');
    await this.prisma.base_historial.createMany({
      data: Object.entries(CAMPOS_HISTORIAL)
        .filter(([campo]) => texto(previo[campo]) !== texto(nuevo[campo]))
        .map(([campo, etiqueta]) => ({
          id_registro: id,
          campo,
          texto: textoCambio(
            etiqueta,
            texto(previo[campo]),
            texto(nuevo[campo]),
          ),
          ...autoria(user),
        })),
    });
  }

  private async cambioSeguimiento(
    anterior: bigint | null,
    nuevo: number | null,
  ) {
    const id = nuevo === null ? null : BigInt(nuevo);
    if (anterior === id) return null;
    const opciones = await this.prisma.venta_seguimiento.findMany({
      where: { id: { in: [anterior, id].filter((v) => v !== null) } },
    });
    const opcion = (valor: bigint | null) =>
      opciones.find((o) => o.id === valor);
    if (id !== null && !opcion(id)?.activo) {
      throw new BadRequestException('Seguimiento no válido');
    }
    return {
      id,
      texto: textoSeguimiento(opcion(anterior)?.nombre, opcion(id)?.nombre),
    };
  }

  async cambiarSeguimiento(
    idRegistro: number,
    seguimiento: number | null,
    user: JwtPayload,
  ) {
    const id = await this.bases.registroVisible(idRegistro, user, 'editar');
    const previo = await this.prisma.venta_formulario.findUnique({
      where: { id_registro: id },
      select: { id_seguimiento: true },
    });
    if (!previo) {
      throw new BadRequestException('La venta todavía no se ha enviado');
    }
    const cambio = await this.cambioSeguimiento(
      previo.id_seguimiento,
      seguimiento,
    );
    if (cambio) {
      const ahora = new Date();
      await this.prisma.$transaction([
        this.prisma.venta_formulario.update({
          where: { id_registro: id },
          data: { id_seguimiento: cambio.id, actualizado_en: ahora },
        }),
        this.prisma.base_registro.update({
          where: { id },
          data: { actualizado_en: ahora },
        }),
        this.prisma.base_historial.create({
          data: {
            id_registro: id,
            campo: 'seguimiento',
            texto: cambio.texto,
            creado_en: ahora,
            ...autoria(user),
          },
        }),
        this.prisma.base_comentario.create({
          data: {
            id_registro: id,
            id_usuario: BigInt(user.id),
            texto: cambio.texto,
            creado_en: ahora,
          },
        }),
      ]);
      this.gateway.avisarCambio();
    }
    return { id: Number(id), seguimiento };
  }
}
