import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../core/prisma/prisma.service';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import {
  AsignarRegistrosDto,
  ListarRegistrosDto,
  MAX_REGISTROS_POR_ASIGNACION,
} from './dto/bases.dto';
import { CARGOS_ASESOR, esCargoAsesor, normalizarCargo } from './cargos';
import { AccesosService, type Nivel } from './tablas/accesos.service';
import {
  inicioDiaLima,
  inicioMesVisible,
  inicioSemanaVisible,
} from './hojas';
import { VentasGateway } from './ventas.gateway';

const CLAVE_CANCELADO = 'cancelado';

function texto(valor?: string | null) {
  const limpio = valor?.replace(/\s+/g, ' ').trim();
  return limpio ? limpio : null;
}

function fechaLocal(valor?: string) {
  if (!valor) return null;
  const sinZona = valor.replace(/(Z|[+-]\d{2}:?\d{2})$/, '');
  const fecha = new Date(`${sinZona}Z`);
  return Number.isNaN(fecha.getTime()) ? null : fecha;
}

type Omitido = { numero: string; motivo: 'ya-en-base' | 'repetido' };

@Injectable()
export class BasesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: VentasGateway,
    private readonly accesos: AccesosService,
  ) {}

  async listarDiasPermitidos(idAsesor: number, user: JwtPayload) {
    if (user.rol === 'Empleado' && Number(user.id) !== idAsesor) {
      throw new ForbiddenException('Acceso denegado');
    }
    const dias = await this.prisma.asesor_dia_permitido.findMany({
      where: { id_asesor: BigInt(idAsesor) },
      orderBy: { fecha: 'desc' },
      select: { fecha: true },
    });
    return dias.map((d) => d.fecha.toISOString().slice(0, 10));
  }

  async guardarDiasPermitidos(
    idAsesor: number,
    fechas: string[],
    user: JwtPayload,
  ) {
    await this.validarAsesores([idAsesor], user);
    const id = BigInt(idAsesor);
    await this.prisma.$transaction([
      this.prisma.asesor_dia_permitido.deleteMany({ where: { id_asesor: id } }),
      this.prisma.asesor_dia_permitido.createMany({
        data: [...new Set(fechas)].map((fecha) => ({
          id_asesor: id,
          fecha: new Date(`${fecha}T00:00:00Z`),
          otorgado_por: BigInt(user.id),
        })),
      }),
    ]);
    this.gateway.avisarCambio();
    return this.listarDiasPermitidos(idAsesor, user);
  }

  async obtenerVentasDesde(idAsesor: number, user: JwtPayload) {
    if (user.rol === 'Empleado' && Number(user.id) !== idAsesor) {
      throw new ForbiddenException('Acceso denegado');
    }
    const permiso = await this.prisma.asesor_ventas_desde.findUnique({
      where: { id_asesor: BigInt(idAsesor) },
      select: { desde: true },
    });
    return { desde: permiso?.desde.toISOString().slice(0, 10) ?? null };
  }

  async guardarVentasDesde(
    idAsesor: number,
    desde: string | null,
    user: JwtPayload,
  ) {
    await this.validarAsesores([idAsesor], user);
    const id = BigInt(idAsesor);
    if (desde === null) {
      await this.prisma.asesor_ventas_desde.deleteMany({
        where: { id_asesor: id },
      });
    } else {
      const datos = {
        desde: new Date(`${desde}T00:00:00Z`),
        otorgado_por: BigInt(user.id),
      };
      await this.prisma.asesor_ventas_desde.upsert({
        where: { id_asesor: id },
        create: { id_asesor: id, ...datos },
        update: datos,
      });
    }
    this.gateway.avisarCambio();
    return { desde };
  }

  private async limiteVentasAsesor(user: JwtPayload) {
    const mes = inicioMesVisible();
    const { desde } = await this.obtenerVentasDesde(Number(user.id), user);
    const permitido = desde ? inicioDiaLima(desde) : null;
    return permitido && permitido < mes ? permitido : mes;
  }

  async listarEstados() {
    const estados = await this.prisma.base_estado.findMany({
      where: { activo: true },
      orderBy: [{ orden: 'asc' }, { id: 'asc' }],
      select: { id: true, nombre: true, clave: true, color: true, orden: true },
    });
    return estados.map((e) => ({ ...e, id: Number(e.id) }));
  }

  async listarCatalogoEstados() {
    const estados = await this.prisma.base_estado.findMany({
      orderBy: [{ orden: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        nombre: true,
        color: true,
        orden: true,
        activo: true,
        _count: { select: { base_registro: true } },
      },
    });
    return estados.map((e) => ({
      id: Number(e.id),
      nombre: e.nombre,
      color: e.color,
      orden: e.orden,
      activo: e.activo,
      registros: e._count.base_registro,
    }));
  }

  private async nombreEstadoLibre(nombre: string, excluirId?: bigint) {
    const limpio = nombre.replace(/\s+/g, ' ').trim().toUpperCase();
    const existente = await this.prisma.base_estado.findFirst({
      where: {
        nombre: { equals: limpio, mode: 'insensitive' },
        ...(excluirId ? { id: { not: excluirId } } : {}),
      },
      select: { id: true },
    });
    if (existente) {
      throw new BadRequestException(`Ya existe un estado llamado "${limpio}"`);
    }
    return limpio;
  }

  async crearEstado(nombre: string, color: string) {
    const limpio = await this.nombreEstadoLibre(nombre);
    const ultimo = await this.prisma.base_estado.aggregate({
      _max: { orden: true },
    });
    const creado = await this.prisma.base_estado.create({
      data: {
        nombre: limpio,
        color: color.toUpperCase(),
        orden: (ultimo._max.orden ?? 0) + 1,
      },
    });
    return { ...creado, id: Number(creado.id) };
  }

  async actualizarEstado(
    id: number,
    cambios: { nombre?: string; color?: string; activo?: boolean },
  ) {
    const existe = await this.prisma.base_estado.findUnique({
      where: { id: BigInt(id) },
      select: { id: true },
    });
    if (!existe) throw new NotFoundException('Estado no encontrado');

    const data: Prisma.base_estadoUpdateInput = { actualizado_en: new Date() };
    if (cambios.nombre !== undefined) {
      data.nombre = await this.nombreEstadoLibre(cambios.nombre, existe.id);
    }
    if (cambios.color !== undefined) data.color = cambios.color.toUpperCase();
    if (cambios.activo !== undefined) data.activo = cambios.activo;

    const actualizado = await this.prisma.base_estado.update({
      where: { id: existe.id },
      data,
    });
    return { ...actualizado, id: Number(actualizado.id) };
  }

  async ordenarEstados(ids: number[]) {
    const unicos = [...new Set(ids)];
    const total = await this.prisma.base_estado.count();
    if (unicos.length !== ids.length || unicos.length !== total) {
      throw new BadRequestException(
        'El orden debe incluir todos los estados una vez',
      );
    }
    await this.prisma.$transaction(
      unicos.map((id, i) =>
        this.prisma.base_estado.update({
          where: { id: BigInt(id) },
          data: { orden: i + 1 },
        }),
      ),
    );
    return { ordenados: unicos.length };
  }

  async eliminarEstado(id: number) {
    const estado = await this.prisma.base_estado.findUnique({
      where: { id: BigInt(id) },
      select: {
        id: true,
        clave: true,
        _count: { select: { base_registro: true } },
      },
    });
    if (!estado) throw new NotFoundException('Estado no encontrado');
    if (estado.clave) {
      throw new BadRequestException(
        'Este estado lo usa el sistema y no se puede eliminar',
      );
    }
    if (estado._count.base_registro > 0) {
      throw new BadRequestException(
        `Hay ${estado._count.base_registro} registros con este estado. Desactívalo en lugar de eliminarlo.`,
      );
    }
    await this.prisma.base_estado.delete({ where: { id: estado.id } });
    return { eliminado: true };
  }

  async verificarNumeros(numeros: string[]) {
    const unicos = [...new Set(numeros)];
    if (unicos.length === 0) return { existentes: [] };

    const filas = await this.prisma.base_registro.findMany({
      where: { numero: { in: unicos } },
      select: {
        numero: true,
        dni: true,
        nombre: true,
        asesor: {
          select: {
            usuario_detalle: { select: { nombres: true, apellidos: true } },
          },
        },
      },
    });

    return {
      existentes: filas.map((f) => ({
        numero: f.numero,
        dni: f.dni,
        nombre: f.nombre,
        asesor: f.asesor.usuario_detalle
          ? `${f.asesor.usuario_detalle.nombres} ${f.asesor.usuario_detalle.apellidos}`.trim()
          : null,
      })),
    };
  }

  async idsEquipoSupervisor(idSupervisor: bigint) {
    const equipos = await this.prisma.equipo.findMany({
      where: { supervisor_id: idSupervisor },
      select: { id: true },
    });
    const equipoIds = equipos.map((e) => e.id);
    if (equipoIds.length === 0) return new Set<string>();

    const fusionados = await this.prisma.grupo_fusionado_equipo.findMany({
      where: {
        grupo_fusionado: {
          grupo_fusionado_equipo: { some: { id_equipo: { in: equipoIds } } },
        },
      },
      select: { id_equipo: true },
    });

    const miembros = await this.prisma.equipo_miembro.findMany({
      where: {
        id_equipo: {
          in: [
            ...new Set([...equipoIds, ...fusionados.map((f) => f.id_equipo)]),
          ],
        },
      },
      select: { id_empleado: true },
    });
    return new Set(miembros.map((m) => m.id_empleado.toString()));
  }

  private async validarAsesores(ids: number[], user: JwtPayload) {
    const asesores = await this.prisma.usuario.findMany({
      where: { id: { in: ids.map((id) => BigInt(id)) }, estado: 'activo' },
      select: {
        id: true,
        usuario_detalle: {
          select: { tipo_empleado: { select: { nombre: true } } },
        },
      },
    });

    const validos = new Set(
      asesores
        .filter((a) =>
          CARGOS_ASESOR.includes(
            normalizarCargo(a.usuario_detalle?.tipo_empleado?.nombre),
          ),
        )
        .map((a) => a.id.toString()),
    );

    const invalidos = ids.filter((id) => !validos.has(String(id)));
    if (invalidos.length > 0) {
      throw new BadRequestException(
        `Usuarios que no son asesores activos: ${invalidos.join(', ')}`,
      );
    }

    if (user.rol === 'Supervisor') {
      const equipo = await this.idsEquipoSupervisor(BigInt(user.id));
      const fuera = ids.filter((id) => !equipo.has(String(id)));
      if (fuera.length > 0) {
        throw new ForbiddenException(
          'Solo puedes asignar registros a asesores de tu equipo',
        );
      }
    }
  }

  async validarEstados(ids: number[]) {
    if (ids.length === 0) return;
    const encontrados = await this.prisma.base_estado.count({
      where: { id: { in: ids.map((id) => BigInt(id)) }, activo: true },
    });
    if (encontrados !== ids.length) {
      throw new BadRequestException(
        'Hay estados que no existen o están inactivos',
      );
    }
  }

  async asignar(dto: AsignarRegistrosDto, user: JwtPayload) {
    const total = dto.asignaciones.reduce((s, a) => s + a.registros.length, 0);
    if (total > MAX_REGISTROS_POR_ASIGNACION) {
      throw new BadRequestException(
        `Máximo ${MAX_REGISTROS_POR_ASIGNACION} registros por asignación`,
      );
    }

    const idsAsesores = [...new Set(dto.asignaciones.map((a) => a.id_asesor))];
    if (idsAsesores.length !== dto.asignaciones.length) {
      throw new BadRequestException('Un asesor aparece más de una vez');
    }

    await this.validarAsesores(idsAsesores, user);
    await this.validarEstados([
      ...new Set(
        dto.asignaciones.flatMap((a) =>
          a.registros.flatMap((r) => (r.id_estado ? [r.id_estado] : [])),
        ),
      ),
    ]);

    const cancelado = await this.prisma.base_estado.findUnique({
      where: { clave: CLAVE_CANCELADO },
      select: { id: true },
    });

    const omitidos: Omitido[] = [];
    const vistos = new Set<string>();
    const observaciones = new Map<string, string>();
    const asignadoEn = new Date();

    const data = dto.asignaciones.flatMap((asignacion) =>
      asignacion.registros.flatMap((r) => {
        if (vistos.has(r.numero)) {
          omitidos.push({ numero: r.numero, motivo: 'repetido' });
          return [];
        }
        vistos.add(r.numero);
        const observacion = r.observaciones?.trim();
        if (observacion) observaciones.set(r.numero, observacion);
        return [
          {
            numero: r.numero,
            dni: texto(r.dni)?.toUpperCase() ?? null,
            nombre: texto(r.nombre),
            fibra: texto(r.fibra)?.toUpperCase() ?? null,
            operador: texto(r.operador),
            fecha_planificacion: fechaLocal(r.fecha_planificacion),
            fecha_texto: texto(r.fecha_texto),
            id_estado: r.id_estado ? BigInt(r.id_estado) : null,
            cancelado_en:
              r.id_estado && r.id_estado === Number(cancelado?.id)
                ? asignadoEn
                : null,
            nombre_archivo: texto(r.nombre_archivo),
            id_asesor: BigInt(asignacion.id_asesor),
            asignado_por: BigInt(user.id),
            asignado_en: asignadoEn,
            actualizado_en: asignadoEn,
          },
        ];
      }),
    );

    const creados = await this.prisma.$transaction(async (tx) => {
      const filas = await tx.base_registro.createManyAndReturn({
        data,
        skipDuplicates: true,
        select: { id: true, numero: true, id_asesor: true },
      });
      const comentarios = filas.flatMap((f) => {
        const observacion = observaciones.get(f.numero);
        return observacion
          ? [
              {
                id_registro: f.id,
                id_usuario: BigInt(user.id),
                texto: observacion,
                creado_en: asignadoEn,
              },
            ]
          : [];
      });
      if (comentarios.length > 0) {
        await tx.base_comentario.createMany({ data: comentarios });
      }
      return filas;
    });

    const guardados = new Set(creados.map((c) => c.numero));
    data.forEach((d) => {
      if (!guardados.has(d.numero)) {
        omitidos.push({ numero: d.numero, motivo: 'ya-en-base' });
      }
    });

    const porAsesor = new Map<string, number>();
    creados.forEach((c) => {
      const clave = c.id_asesor.toString();
      porAsesor.set(clave, (porAsesor.get(clave) ?? 0) + 1);
    });

    if (creados.length > 0) this.gateway.avisarCambio();

    return {
      guardados: creados.length,
      numeros_guardados: [...guardados],
      por_asesor: [...porAsesor].map(([id_asesor, cantidad]) => ({
        id_asesor: Number(id_asesor),
        cantidad,
      })),
      omitidos,
    };
  }

  async alcance(
    user: JwtPayload,
    nivel: Nivel,
  ): Promise<Prisma.base_registroWhereInput> {
    if (user.rol === 'Admin') return {};
    await this.accesos.exigirVodafone(user, nivel);
    if (user.rol === 'Supervisor') {
      const equipo = await this.idsEquipoSupervisor(BigInt(user.id));
      return { id_asesor: { in: [...equipo].map((id) => BigInt(id)) } };
    }
    if (user.rol === 'Empleado' && esCargoAsesor(user.cargo)) {
      return { id_asesor: BigInt(user.id) };
    }
    throw new ForbiddenException('Acceso denegado');
  }

  async registroVisible(id: number, user: JwtPayload, nivel: Nivel) {
    const registro = await this.prisma.base_registro.findFirst({
      where: { AND: [{ id: BigInt(id) }, await this.alcance(user, nivel)] },
      select: { id: true },
    });
    if (!registro) throw new NotFoundException('Registro no encontrado');
    return registro.id;
  }

  async editarRegistro(
    idRegistro: number,
    idEstado: number | null,
    observacion: string | undefined,
    user: JwtPayload,
  ) {
    const id = await this.registroVisible(idRegistro, user, 'editar');
    if (idEstado !== null) await this.validarEstados([idEstado]);

    const actual = await this.prisma.base_registro.findUniqueOrThrow({
      where: { id },
      select: { id_estado: true, estado: { select: { nombre: true } } },
    });
    const nuevoEstado =
      idEstado === null
        ? null
        : await this.prisma.base_estado.findUniqueOrThrow({
            where: { id: BigInt(idEstado) },
            select: { nombre: true, clave: true },
          });

    const cambiaEstado =
      (actual.id_estado === null ? null : Number(actual.id_estado)) !==
      idEstado;
    const nota = observacion?.trim();
    if (!cambiaEstado && !nota) {
      throw new BadRequestException('No hay cambios para guardar');
    }

    const ahora = new Date();
    const comentarios = [
      ...(cambiaEstado
        ? [
            `Estado: ${actual.estado?.nombre ?? 'SIN ESTADO'} → ${nuevoEstado?.nombre ?? 'SIN ESTADO'}`,
          ]
        : []),
      ...(nota ? [nota] : []),
    ];

    await this.prisma.$transaction([
      this.prisma.base_registro.update({
        where: { id },
        data: {
          ...(cambiaEstado
            ? {
                id_estado: idEstado === null ? null : BigInt(idEstado),
                cancelado_en:
                  nuevoEstado?.clave === CLAVE_CANCELADO ? ahora : null,
              }
            : {}),
          actualizado_en: ahora,
        },
      }),
      this.prisma.base_comentario.createMany({
        data: comentarios.map((texto, i) => ({
          id_registro: id,
          id_usuario: BigInt(user.id),
          texto,
          creado_en: new Date(ahora.getTime() + i),
        })),
      }),
    ]);
    this.gateway.avisarCambio();

    return {
      id: Number(id),
      id_estado: idEstado,
      comentarios: comentarios.length,
    };
  }

  async reasignarMasivo(ids: number[], idAsesor: number, user: JwtPayload) {
    await this.validarAsesores([idAsesor], user);
    const unicos = [...new Set(ids)].map((id) => BigInt(id));
    const destino = BigInt(idAsesor);

    const registros = await this.prisma.base_registro.findMany({
      where: {
        AND: [{ id: { in: unicos } }, await this.alcance(user, 'editar')],
      },
      select: {
        id: true,
        id_asesor: true,
        asesor: {
          select: {
            usuario: true,
            usuario_detalle: { select: { nombres: true, apellidos: true } },
          },
        },
      },
    });
    if (registros.length === 0) {
      throw new NotFoundException('No se encontraron registros para reasignar');
    }

    const nuevo = await this.prisma.usuario.findUniqueOrThrow({
      where: { id: destino },
      select: {
        usuario: true,
        usuario_detalle: { select: { nombres: true, apellidos: true } },
      },
    });
    const nombreNuevo = nombreUsuario(nuevo);
    const aMover = registros.filter((r) => r.id_asesor !== destino);
    const ahora = new Date();

    if (aMover.length > 0) {
      await this.prisma.$transaction([
        this.prisma.base_registro.updateMany({
          where: { id: { in: aMover.map((r) => r.id) } },
          data: {
            id_asesor: destino,
            asignado_por: BigInt(user.id),
            asignado_en: ahora,
            actualizado_en: ahora,
          },
        }),
        this.prisma.base_comentario.createMany({
          data: aMover.map((r) => ({
            id_registro: r.id,
            id_usuario: BigInt(user.id),
            texto: `Reasignado de ${nombreUsuario(r.asesor)} a ${nombreNuevo}`,
            creado_en: ahora,
          })),
        }),
      ]);
      this.gateway.avisarCambio();
    }

    return {
      reasignados: aMover.length,
      ya_eran_del_asesor: registros.length - aMover.length,
      no_encontrados: unicos.length - registros.length,
      asesor: nombreNuevo,
    };
  }

  async reasignarRegistro(
    idRegistro: number,
    idAsesor: number,
    user: JwtPayload,
  ) {
    const id = await this.registroVisible(idRegistro, user, 'editar');
    await this.validarAsesores([idAsesor], user);

    const actual = await this.prisma.base_registro.findUniqueOrThrow({
      where: { id },
      select: {
        id_asesor: true,
        asesor: {
          select: {
            usuario: true,
            usuario_detalle: { select: { nombres: true, apellidos: true } },
          },
        },
      },
    });
    if (actual.id_asesor === BigInt(idAsesor)) {
      throw new BadRequestException('El registro ya pertenece a ese asesor');
    }

    const nuevo = await this.prisma.usuario.findUniqueOrThrow({
      where: { id: BigInt(idAsesor) },
      select: {
        usuario: true,
        usuario_detalle: { select: { nombres: true, apellidos: true } },
      },
    });

    const ahora = new Date();
    await this.prisma.$transaction([
      this.prisma.base_registro.update({
        where: { id },
        data: {
          id_asesor: BigInt(idAsesor),
          asignado_por: BigInt(user.id),
          asignado_en: ahora,
          actualizado_en: ahora,
        },
      }),
      this.prisma.base_comentario.create({
        data: {
          id_registro: id,
          id_usuario: BigInt(user.id),
          texto: `Reasignado de ${nombreUsuario(actual.asesor)} a ${nombreUsuario(nuevo)}`,
          creado_en: ahora,
        },
      }),
    ]);
    this.gateway.avisarCambio();

    return {
      id: Number(id),
      id_asesor: idAsesor,
      asesor: nombreUsuario(nuevo),
    };
  }

  async eliminarRegistro(idRegistro: number, user: JwtPayload) {
    const id = await this.registroVisible(idRegistro, user, 'editar');
    const { numero } = await this.prisma.base_registro.delete({
      where: { id },
      select: { numero: true },
    });
    this.gateway.avisarCambio();
    return { id: Number(id), numero, eliminado: true };
  }

  async listarRegistros(query: ListarRegistrosDto, user: JwtPayload) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const filtros: Prisma.base_registroWhereInput[] = [
      // Sin formulario es la vista Base, que exige permiso de edición.
      await this.alcance(user, query.con_formulario ? 'ver' : 'editar'),
    ];

    let termino = (query.search ?? '').trim();
    if (/\bsin\s+estado\b/i.test(termino)) {
      filtros.push(
        query.con_formulario
          ? { formulario: { seguimiento: null } }
          : { id_estado: null },
      );
      termino = termino.replace(/\bsin\s+estado\b/gi, ' ').trim();
    }
    const palabras = termino.split(/\s+/).filter(Boolean);
    if (palabras.length > 0) {
      filtros.push({
        AND: palabras.map((p) => ({ OR: condicionesBusqueda(p) })),
      });
    }
    if (query.estado === 'sin-estado') filtros.push({ id_estado: null });
    else if (query.estado) filtros.push({ id_estado: BigInt(query.estado) });
    if (query.seguimiento) {
      filtros.push({
        formulario: {
          seguimiento:
            query.seguimiento === 'sin' ? null : Number(query.seguimiento),
        },
      });
    }
    if (query.id_asesor) filtros.push({ id_asesor: BigInt(query.id_asesor) });
    if (query.id_supervisor) {
      const equipo = await this.idsEquipoSupervisor(
        BigInt(query.id_supervisor),
      );
      filtros.push({ id_asesor: { in: [...equipo].map((id) => BigInt(id)) } });
    }
    if (!query.con_formulario && user.rol === 'Empleado') {
      const dias = await this.listarDiasPermitidos(Number(user.id), user);
      filtros.push({
        OR: [
          { asignado_en: { gte: inicioSemanaVisible() } },
          ...dias.map((dia) => ({
            asignado_en: {
              gte: inicioDiaLima(dia),
              lt: inicioDiaLima(dia, 1),
            },
          })),
        ],
      });
    }
    if (query.desde || query.hasta) {
      const rango = {
        ...(query.desde ? { gte: new Date(query.desde) } : {}),
        ...(query.hasta ? { lt: new Date(query.hasta) } : {}),
      };
      filtros.push(
        query.con_formulario
          ? { formulario: { creado_en: rango } }
          : { asignado_en: rango },
      );
    }

    if (query.ids) {
      filtros.push({
        id: { in: query.ids.split(',').map((id) => BigInt(id)) },
      });
    }

    // Las canceladas van en la hoja del día en que se cancelaron; las demás, en la del registro.
    const soloCanceladas = query.canceladas === 'si';
    const enFechas = (
      rango: Prisma.DateTimeFilter,
    ): Prisma.base_registroWhereInput =>
      soloCanceladas
        ? { cancelado_en: rango }
        : { formulario: { creado_en: rango } };

    if (query.con_formulario) {
      filtros.push({ formulario: { isNot: null } });
      if (user.rol !== 'Admin') {
        filtros.push(
          enFechas({
            gte:
              user.rol === 'Empleado'
                ? await this.limiteVentasAsesor(user)
                : inicioSemanaVisible(),
          }),
        );
      }
    }
    if (query.hoja) {
      filtros.push(
        enFechas({
          gte: inicioDiaLima(query.hoja),
          lt: inicioDiaLima(query.hoja, 1),
        }),
      );
    }
    if (soloCanceladas) {
      filtros.push({ estado: { clave: CLAVE_CANCELADO } });
    } else if (query.canceladas === 'no') {
      filtros.push({
        OR: [
          { id_estado: null },
          { estado: { clave: null } },
          { estado: { clave: { not: CLAVE_CANCELADO } } },
        ],
      });
    }

    const where: Prisma.base_registroWhereInput = { AND: filtros };

    const [total, filas] = await Promise.all([
      this.prisma.base_registro.count({ where }),
      this.prisma.base_registro.findMany({
        where,
        orderBy:
          query.orden === 'actualizado'
            ? [
                { actualizado_en: { sort: 'desc', nulls: 'last' } },
                { id: 'desc' },
              ]
            : [
                soloCanceladas
                  ? { cancelado_en: 'desc' }
                  : { asignado_en: 'desc' },
                { id: 'desc' },
              ],
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          dni: true,
          nombre: true,
          numero: true,
          fibra: true,
          operador: true,
          fecha_planificacion: true,
          fecha_texto: true,
          nombre_archivo: true,
          asignado_en: true,
          actualizado_en: true,
          estado: { select: { id: true, nombre: true, color: true } },
          asesor: {
            select: {
              id: true,
              usuario: true,
              usuario_detalle: { select: { nombres: true, apellidos: true } },
            },
          },
          comentarios: {
            orderBy: { creado_en: 'desc' },
            take: 1,
            select: { texto: true, creado_en: true },
          },
          _count: { select: { comentarios: true } },
          formulario: { select: { seguimiento: true } },
        },
      }),
    ]);

    return {
      total,
      page,
      limit,
      registros: filas.map((f) => ({
        id: Number(f.id),
        dni: f.dni,
        nombre: f.nombre,
        numero: f.numero,
        fibra: f.fibra,
        operador: f.operador,
        fecha_planificacion: f.fecha_planificacion,
        fecha_texto: f.fecha_texto,
        nombre_archivo: f.nombre_archivo,
        asignado_en: f.asignado_en,
        actualizado_en: f.actualizado_en,
        enviado: f.formulario !== null,
        seguimiento: f.formulario?.seguimiento ?? null,
        estado: f.estado
          ? {
              id: Number(f.estado.id),
              nombre: f.estado.nombre,
              color: f.estado.color,
            }
          : null,
        asesor: {
          id: Number(f.asesor.id),
          nombre: nombreUsuario(f.asesor),
        },
        ultimo_comentario: f.comentarios[0]?.texto ?? null,
        total_comentarios: f._count.comentarios,
      })),
    };
  }

  async opcionesFiltro(user: JwtPayload) {
    const datosUsuario = {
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

    const supervisores = await this.prisma.usuario.findMany({
      where:
        user.rol === 'Supervisor'
          ? { id: BigInt(user.id) }
          : {
              estado: 'activo',
              usuario_detalle: { rol: { nombre: 'Supervisor' } },
            },
      select: datosUsuario,
    });

    const equipos = new Map<string, Set<string>>();
    for (const s of supervisores) {
      equipos.set(s.id.toString(), await this.idsEquipoSupervisor(s.id));
    }

    const candidatos = await this.prisma.usuario.findMany({
      where: {
        estado: 'activo',
        ...(user.rol === 'Supervisor'
          ? {
              id: {
                in: [...(equipos.get(String(user.id)) ?? [])].map((id) =>
                  BigInt(id),
                ),
              },
            }
          : {}),
      },
      select: datosUsuario,
    });
    const asesores = candidatos.filter((u) =>
      CARGOS_ASESOR.includes(
        normalizarCargo(u.usuario_detalle?.tipo_empleado?.nombre),
      ),
    );
    const idsAsesores = new Set(asesores.map((a) => a.id.toString()));
    const porNombre = (a: { nombre: string }, b: { nombre: string }) =>
      a.nombre.localeCompare(b.nombre, 'es');

    return {
      supervisores: supervisores
        .map((s) => ({
          id: Number(s.id),
          nombre: nombreUsuario(s),
          asesores: [...(equipos.get(s.id.toString()) ?? [])]
            .filter((id) => idsAsesores.has(id))
            .map(Number),
        }))
        .sort(porNombre),
      asesores: asesores
        .map((a) => ({
          id: Number(a.id),
          nombre: nombreUsuario(a),
          cargo: a.usuario_detalle?.tipo_empleado?.nombre ?? null,
          activo: a.estado === 'activo',
        }))
        .sort(porNombre),
    };
  }

  async resumenAsesores(user: JwtPayload) {
    const grupos = await this.prisma.base_registro.groupBy({
      by: ['id_asesor'],
      where: await this.alcance(user, 'ver'),
      _count: { _all: true },
    });
    const clientes = new Map(
      grupos.map((g) => [g.id_asesor.toString(), g._count._all]),
    );

    const equipo =
      user.rol === 'Supervisor'
        ? [...(await this.idsEquipoSupervisor(BigInt(user.id)))].map((id) =>
            BigInt(id),
          )
        : null;

    const usuarios = await this.prisma.usuario.findMany({
      where: {
        OR: [
          {
            estado: { in: ['activo', 'inactivo'] },
            usuario_detalle: {
              tipo_empleado: {
                nombre: {
                  in: ['Asesor', 'Asesor Vodafone'],
                  mode: 'insensitive',
                },
              },
            },
            ...(equipo ? { id: { in: equipo } } : {}),
          },
          { id: { in: grupos.map((g) => g.id_asesor) } },
        ],
      },
      select: {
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
      },
    });
    return usuarios
      .map((u) => ({
        id: Number(u.id),
        nombre: nombreUsuario(u),
        cargo: u.usuario_detalle?.tipo_empleado?.nombre ?? null,
        activo: u.estado === 'activo',
        total_clientes: clientes.get(u.id.toString()) ?? 0,
      }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }

  async listarComentarios(idRegistro: number, user: JwtPayload) {
    const id = await this.registroVisible(idRegistro, user, 'ver');
    const comentarios = await this.prisma.base_comentario.findMany({
      where: { id_registro: id },
      orderBy: [{ creado_en: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        texto: true,
        creado_en: true,
        usuario: {
          select: {
            usuario: true,
            usuario_detalle: {
              select: {
                nombres: true,
                apellidos: true,
                rol: { select: { nombre: true } },
                tipo_empleado: { select: { nombre: true } },
              },
            },
          },
        },
      },
    });
    return comentarios.map((c) => ({
      id: Number(c.id),
      texto: c.texto,
      creado_en: c.creado_en,
      autor: nombreUsuario(c.usuario),
      rol:
        c.usuario.usuario_detalle?.tipo_empleado?.nombre ??
        c.usuario.usuario_detalle?.rol.nombre ??
        null,
    }));
  }

  async agregarComentario(
    idRegistro: number,
    textoComentario: string,
    user: JwtPayload,
  ) {
    const id = await this.registroVisible(idRegistro, user, 'editar');
    const limpio = textoComentario.trim();
    if (!limpio) throw new BadRequestException('El comentario está vacío');
    await this.prisma.base_comentario.create({
      data: { id_registro: id, id_usuario: BigInt(user.id), texto: limpio },
    });
    await this.prisma.base_registro.update({
      where: { id },
      data: { actualizado_en: new Date() },
    });
    this.gateway.avisarCambio();
    const [comentario] = await this.listarComentarios(idRegistro, user);
    return comentario;
  }
}

const DESFASE_LIMA_HORAS = 5;

function diaBuscado(palabra: string) {
  const partes = palabra.match(
    /^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2}|\d{4}))?$/,
  );
  if (!partes) return null;
  const dia = Number(partes[1]);
  const mes = Number(partes[2]);
  const anioTexto = partes[3];
  const anio = anioTexto
    ? Number(anioTexto.length === 2 ? `20${anioTexto}` : anioTexto)
    : new Date().getUTCFullYear();
  const inicio = new Date(Date.UTC(anio, mes - 1, dia));
  if (inicio.getUTCMonth() !== mes - 1 || inicio.getUTCDate() !== dia) {
    return null;
  }
  return { anio, mes, dia };
}

function condicionesBusqueda(
  palabra: string,
): Prisma.base_registroWhereInput[] {
  if (/^#\d{1,15}$/.test(palabra)) return [{ id: BigInt(palabra.slice(1)) }];

  const texto = { contains: palabra, mode: 'insensitive' as const };
  const condiciones: Prisma.base_registroWhereInput[] = [
    { dni: texto },
    { nombre: texto },
    { fibra: texto },
    { operador: texto },
    { fecha_texto: texto },
    { nombre_archivo: texto },
    { estado: { nombre: texto } },
    {
      asesor: {
        OR: [
          { usuario: texto },
          {
            usuario_detalle: {
              OR: [
                { nombres: texto },
                { apellidos: texto },
                { tipo_empleado: { nombre: texto } },
              ],
            },
          },
        ],
      },
    },
    { comentarios: { some: { texto } } },
  ];

  const digitos = palabra.replace(/\D/g, '');
  if (digitos && !/[a-z]/i.test(palabra)) {
    condiciones.push({ numero: { contains: digitos } });
  }
  if (/^\d{1,15}$/.test(palabra)) condiciones.push({ id: BigInt(palabra) });

  const dia = diaBuscado(palabra);
  if (dia) {
    const { anio, mes, dia: d } = dia;
    condiciones.push(
      {
        fecha_planificacion: {
          gte: new Date(Date.UTC(anio, mes - 1, d)),
          lt: new Date(Date.UTC(anio, mes - 1, d + 1)),
        },
      },
      {
        asignado_en: {
          gte: new Date(Date.UTC(anio, mes - 1, d, DESFASE_LIMA_HORAS)),
          lt: new Date(Date.UTC(anio, mes - 1, d + 1, DESFASE_LIMA_HORAS)),
        },
      },
    );
  }

  return condiciones;
}

export function nombreUsuario(u: {
  usuario: string;
  usuario_detalle: { nombres: string; apellidos: string } | null;
}) {
  return u.usuario_detalle
    ? `${u.usuario_detalle.nombres} ${u.usuario_detalle.apellidos}`
        .replace(/\s+/g, ' ')
        .trim()
    : u.usuario;
}
