import {
  Injectable,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ComisionGateway } from './comision.gateway';
import { CrearComisionDto } from './dto/crear-comision.dto';
import { ActualizarComisionDto } from './dto/actualizar-comision.dto';

@Injectable()
export class ComisionVentaService {
  // Inyectamos el gateway para poder emitir eventos en tiempo real
  constructor(
    private prisma: PrismaService,
    private gateway: ComisionGateway,
  ) {}

  // ─────────────────────────────────────────────
  // EMPLEADO: Mis propias ventas + stats
  // ─────────────────────────────────────────────
  async misVentas(idEmpleado: number) {
    const [ventas, stats] = await Promise.all([
      this.prisma.comision_venta.findMany({
        where: { id_asesor: BigInt(idEmpleado) },
        include: { campana: { select: { id: true, nombre: true } } },
        orderBy: { fecha_venta: 'desc' },
      }),
      this.calcularStats({ id_asesor: BigInt(idEmpleado) }),
    ]);

    return { ventas: this.serialize(ventas), stats };
  }

  async crearVenta(idEmpleado: number, dto: CrearComisionDto) {
    const venta = await this.prisma.comision_venta.create({
      data: {
        id_asesor: BigInt(idEmpleado),
        dni_cliente: dto.dni_cliente,
        nombre_cliente: dto.nombre_cliente,
        id_campana: dto.id_campana ? BigInt(dto.id_campana) : null,
        estado: dto.estado || 'firmado',
        fecha_venta: new Date(),
      },
      include: { campana: { select: { id: true, nombre: true } } },
    });

    // Notifica a todos los clientes conectados que se creó una venta
    this.gateway.notificarVentaCreada(this.serialize(venta));

    return this.serialize(venta);
  }

  // Supervisor crea una venta para un asesor de su equipo.
  // Verifica que el asesor pertenezca al equipo antes de crear.
  async crearVentaParaAsesor(
    idSupervisor: number,
    idAsesor: number,
    dto: CrearComisionDto,
  ) {
    // Verificar que el asesor pertenece al equipo del supervisor
    const miembros = await this.obtenerMiembrosEquipo(BigInt(idSupervisor));
    const pertenece = miembros.some((m) => m.id_empleado === BigInt(idAsesor));

    if (!pertenece) {
      throw new ForbiddenException(
        'No puedes crear ventas para un asesor fuera de tu equipo',
      );
    }

    // Reutilizamos crearVenta con el id del asesor
    return this.crearVenta(idAsesor, dto);
  }

  // ─────────────────────────────────────────────
  // SUPERVISOR: Ventas de su equipo
  // ─────────────────────────────────────────────
  async ventasEquipo(idSupervisor: number) {
    const miembros = await this.obtenerMiembrosEquipo(BigInt(idSupervisor));
    const idsEmpleados = miembros.map((m) => m.id_empleado);

    if (idsEmpleados.length === 0) {
      return { asesores: [], stats: this.statsVacios() };
    }

    const [ventas, equipoInfo] = await Promise.all([
      this.prisma.comision_venta.findMany({
        where: { id_asesor: { in: idsEmpleados } },
        include: {
          campana: { select: { nombre: true } },
          usuario: {
            include: {
              usuario_detalle: {
                select: {
                  nombres: true,
                  apellidos: true,
                  campana: { select: { nombre: true } },
                },
              },
            },
          },
        },
        orderBy: { fecha_venta: 'desc' },
      }),
      this.obtenerNombreEquipo(BigInt(idSupervisor)),
    ]);

    // Agrupar por asesor para la tabla "Listado de Asesores"
    const asesoresMap = new Map();
    for (const v of ventas) {
      const key = v.id_asesor.toString();
      if (!asesoresMap.has(key)) {
        asesoresMap.set(key, {
          id_empleado: v.id_asesor.toString(),
          nombre: `${v.usuario.usuario_detalle.nombres} ${v.usuario.usuario_detalle.apellidos}`,
          campana: v.campana?.nombre || 'Sin campaña',
          equipo: equipoInfo,
          ultima_fecha: v.fecha_venta,
          ventas_count: 0,
        });
      }
      asesoresMap.get(key).ventas_count++;
      if (v.fecha_venta > asesoresMap.get(key).ultima_fecha) {
        asesoresMap.get(key).ultima_fecha = v.fecha_venta;
      }
    }

    const stats = await this.calcularStats({ id_asesor: { in: idsEmpleados } });

    return {
      equipo: equipoInfo,
      asesores: this.serialize(Array.from(asesoresMap.values())),
      stats,
    };
  }

  async ventasDeUnAsesor(idSupervisor: number, idAsesor: number) {
    // Verificar que el asesor pertenece al equipo del supervisor
    const miembros = await this.obtenerMiembrosEquipo(BigInt(idSupervisor));
    const pertenece = miembros.some((m) => m.id_empleado === BigInt(idAsesor));

    if (!pertenece) {
      throw new ForbiddenException('Este asesor no pertenece a tu equipo');
    }

    const [ventas, detalleAsesor, stats] = await Promise.all([
      this.prisma.comision_venta.findMany({
        where: { id_asesor: BigInt(idAsesor) },
        include: { campana: { select: { id: true, nombre: true } } },
        orderBy: { fecha_venta: 'desc' },
      }),
      this.prisma.usuario_detalle.findUnique({
        where: { id_empleado: BigInt(idAsesor) },
        select: { nombres: true, apellidos: true },
      }),
      this.calcularStats({ id_asesor: BigInt(idAsesor) }),
    ]);

    return {
      asesor: {
        id: idAsesor.toString(),
        nombre: `${detalleAsesor.nombres} ${detalleAsesor.apellidos}`,
      },
      ventas: this.serialize(ventas),
      stats,
    };
  }

  // ─────────────────────────────────────────────
  // ADMIN: Todos los empleados
  // ─────────────────────────────────────────────
  async ventasTodos() {
    const [ventas] = await Promise.all([
      this.prisma.comision_venta.findMany({
        include: {
          campana: { select: { nombre: true } },
          usuario: {
            include: {
              usuario_detalle: {
                select: {
                  nombres: true,
                  apellidos: true,
                  campana: { select: { nombre: true } },
                },
              },
            },
          },
        },
        orderBy: { fecha_venta: 'desc' },
      }),
    ]);

    // Obtener equipos de cada asesor
    const asesorIds = [...new Set(ventas.map((v) => v.id_asesor))];
    const equipos = await this.prisma.equipo_miembro.findMany({
      where: { id_empleado: { in: asesorIds } },
      include: { equipo: { select: { nombre: true } } },
    });

    const equipoMap = new Map();
    for (const e of equipos) {
      equipoMap.set(e.id_empleado.toString(), e.equipo.nombre);
    }

    // Agrupar por asesor
    const asesoresMap = new Map();
    for (const v of ventas) {
      const key = v.id_asesor.toString();
      if (!asesoresMap.has(key)) {
        asesoresMap.set(key, {
          id_empleado: v.id_asesor.toString(),
          nombre: `${v.usuario.usuario_detalle.nombres} ${v.usuario.usuario_detalle.apellidos}`,
          campana: v.campana?.nombre || 'Sin campaña',
          area: v.usuario.usuario_detalle.campana?.nombre || 'General',
          equipo: equipoMap.get(key) || 'Sin equipo',
          ultima_fecha: v.fecha_venta,
          ventas_count: 0,
        });
      }
      asesoresMap.get(key).ventas_count++;
      if (v.fecha_venta > asesoresMap.get(key).ultima_fecha) {
        asesoresMap.get(key).ultima_fecha = v.fecha_venta;
      }
    }

    const stats = await this.calcularStats({});

    return {
      asesores: this.serialize(Array.from(asesoresMap.values())),
      stats,
    };
  }

  async ventasDeCualquierAsesor(idAsesor: number) {
    const [ventas, detalleAsesor, stats] = await Promise.all([
      this.prisma.comision_venta.findMany({
        where: { id_asesor: BigInt(idAsesor) },
        include: { campana: { select: { id: true, nombre: true } } },
        orderBy: { fecha_venta: 'desc' },
      }),
      this.prisma.usuario_detalle.findUnique({
        where: { id_empleado: BigInt(idAsesor) },
        select: { nombres: true, apellidos: true },
      }),
      this.calcularStats({ id_asesor: BigInt(idAsesor) }),
    ]);

    if (!detalleAsesor) {
      throw new NotFoundException('Asesor no encontrado');
    }

    return {
      asesor: {
        id: idAsesor.toString(),
        nombre: `${detalleAsesor.nombres} ${detalleAsesor.apellidos}`,
      },
      ventas: this.serialize(ventas),
      stats,
    };
  }

  // ─────────────────────────────────────────────
  // EDITAR (Supervisor / Admin)
  // ─────────────────────────────────────────────
  async actualizarVenta(
    idVenta: number,
    idUsuario: number,
    rol: string,
    dto: ActualizarComisionDto,
  ) {
    const venta = await this.prisma.comision_venta.findUnique({
      where: { id: BigInt(idVenta) },
    });

    if (!venta) {
      throw new NotFoundException('Venta no encontrada');
    }

    // Si es supervisor, verificar que pertenece a su equipo
    if (rol === 'Supervisor') {
      const miembros = await this.obtenerMiembrosEquipo(BigInt(idUsuario));
      const pertenece = miembros.some((m) => m.id_empleado === venta.id_asesor);
      if (!pertenece) {
        throw new ForbiddenException(
          'No puedes editar ventas fuera de tu equipo',
        );
      }
    }

    const data: any = { actualizado_en: new Date() };
    if (dto.dni_cliente !== undefined) data.dni_cliente = dto.dni_cliente;
    if (dto.nombre_cliente !== undefined)
      data.nombre_cliente = dto.nombre_cliente;
    if (dto.id_campana !== undefined)
      data.id_campana = dto.id_campana ? BigInt(dto.id_campana) : null;
    if (dto.estado !== undefined) data.estado = dto.estado;

    // Registrar en historial
    await this.prisma.comision_historial.create({
      data: {
        id_venta: BigInt(idVenta),
        id_empleado: BigInt(idUsuario),
        estado_anterior: venta.estado,
        estado_nuevo: dto.estado || venta.estado,
        comentario: `Editado por ${rol}`,
      },
    });

    const actualizada = await this.prisma.comision_venta.update({
      where: { id: BigInt(idVenta) },
      data,
      include: { campana: { select: { id: true, nombre: true } } },
    });

    // Notifica a todos los clientes conectados que se editó una venta
    this.gateway.notificarVentaActualizada(this.serialize(actualizada));

    return this.serialize(actualizada);
  }

  async eliminarVenta(idVenta: number) {
    const venta = await this.prisma.comision_venta.findUnique({
      where: { id: BigInt(idVenta) },
    });

    if (!venta) {
      throw new NotFoundException('Venta no encontrada');
    }

    // Eliminar historial asociado primero por integridad referencial
    await this.prisma.comision_historial.deleteMany({
      where: { id_venta: BigInt(idVenta) },
    });

    // Eliminar la venta de la base de datos
    const eliminada = await this.prisma.comision_venta.delete({
      where: { id: BigInt(idVenta) },
      include: { campana: { select: { id: true, nombre: true } } },
    });

    // Notifica a todos los clientes conectados que se eliminó una venta
    this.gateway.notificarVentaEliminada(this.serialize(eliminada));

    return this.serialize(eliminada);
  }

  // ─────────────────────────────────────────────
  // HELPERS
  // ─────────────────────────────────────────────
  private async calcularStats(where: any) {
    const [total, firmadas, cierres, canceladas] = await Promise.all([
      this.prisma.comision_venta.count({ where }),
      this.prisma.comision_venta.count({
        where: { ...where, estado: 'firmado' },
      }),
      this.prisma.comision_venta.count({
        where: { ...where, estado: 'cierre_completo' },
      }),
      this.prisma.comision_venta.count({
        where: { ...where, estado: 'cancelada' },
      }),
    ]);

    return { total, firmadas, cierres, canceladas };
  }

  private statsVacios() {
    return { total: 0, firmadas: 0, cierres: 0, canceladas: 0 };
  }

  private async obtenerMiembrosEquipo(idSupervisor: bigint) {
    const equipos = await this.prisma.equipo.findMany({
      where: { supervisor_id: idSupervisor },
      select: { id: true },
    });

    const equipoIds = equipos.map((e) => e.id);

    if (equipoIds.length === 0) return [];

    const fusionados = await this.prisma.grupo_fusionado_equipo.findMany({
      where: {
        grupo_fusionado: {
          grupo_fusionado_equipo: {
            some: { id_equipo: { in: equipoIds } },
          },
        },
      },
      select: { id_equipo: true },
    });

    const todosEquipoIds = [
      ...new Set([...equipoIds, ...fusionados.map((f) => f.id_equipo)]),
    ];

    return this.prisma.equipo_miembro.findMany({
      where: { id_equipo: { in: todosEquipoIds } },
      select: { id_empleado: true },
    });
  }

  private async obtenerNombreEquipo(idSupervisor: bigint): Promise<string> {
    const equipo = await this.prisma.equipo.findFirst({
      where: { supervisor_id: idSupervisor },
      select: { id: true, nombre: true },
    });

    if (!equipo) return 'Sin equipo';

    const fusion = await this.prisma.grupo_fusionado_equipo.findFirst({
      where: { id_equipo: equipo.id },
      include: { grupo_fusionado: { select: { nombre: true } } },
    });

    if (fusion) {
      return `${equipo.nombre} (${fusion.grupo_fusionado.nombre})`;
    }

    return equipo.nombre;
  }

  // Serializa BigInt a string y Date a ISO string para JSON
  private serialize(obj: any): any {
    if (typeof obj === 'bigint') return obj.toString();
    if (obj instanceof Date) return obj.toISOString();
    if (Array.isArray(obj)) return obj.map((item) => this.serialize(item));
    if (obj !== null && typeof obj === 'object') {
      return Object.fromEntries(
        Object.entries(obj).map(([k, v]) => [k, this.serialize(v)]),
      );
    }
    return obj;
  }
}
