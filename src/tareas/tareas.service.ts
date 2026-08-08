import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { TareasGateway } from './tareas.gateway';
import { CrearTareaDto } from './dto/crear-tarea.dto';
import { EntregarTareaDto } from './dto/actualizar-tarea.dto';

@Injectable()
export class TareasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tareasGateway: TareasGateway,
  ) {}

  private serializar<T>(data: T): T {
    return JSON.parse(
      JSON.stringify(data, (_, value) =>
        typeof value === 'bigint' ? value.toString() : value,
      ),
    );
  }

  // Obtener personas/empleados según la jerarquía de roles
  async findPersonas(role: string, userId?: string) {
    const rolNormalizado = role?.toLowerCase();

    // 1. ADMINISTRADOR: Devuelve a todos los perfiles registrados
    if (rolNormalizado === 'admin' || rolNormalizado === 'administrador') {
      const perfiles = await this.prisma.usuario_detalle.findMany();

      return this.serializar(
        perfiles.map((p: any) => ({
          id: p.id_empleado || p.id,
          nombreCompleto:
            `${p.nombres || ''} ${p.apellidos || ''}`.trim() || 'Sin Nombre',
          cargo: p.cargo || 'Empleado',
        })),
      );
    }

    // 2. SUPERVISOR: Devuelve a los miembros asignados o en su defecto a todos
    if (
      (rolNormalizado === 'supervisor' || rolNormalizado === 'jefe') &&
      userId
    ) {
      const miembros = await this.prisma.equipo_miembro.findMany({
        where: {
          equipo: {
            supervisor_id: BigInt(userId),
          },
        },
      });

      const idsEmpleados = miembros.map((m: any) => m.id_empleado);

      // Si no tiene miembros asignados aún en la tabla equipo_miembro, devuelve todos
      const perfilesEquipo = await this.prisma.usuario_detalle.findMany({
        where:
          idsEmpleados.length > 0
            ? { id_empleado: { in: idsEmpleados } }
            : {},
      });

      return this.serializar(
        perfilesEquipo.map((p: any) => ({
          id: p.id_empleado || p.id,
          nombreCompleto:
            `${p.nombres || ''} ${p.apellidos || ''}`.trim() || 'Sin Nombre',
          cargo: p.cargo || 'Empleado',
        })),
      );
    }

    // Por defecto devuelve todos los usuarios registrados
    const perfilesBase = await this.prisma.usuario_detalle.findMany();
    return this.serializar(
      perfilesBase.map((p: any) => ({
        id: p.id_empleado || p.id,
        nombreCompleto:
          `${p.nombres || ''} ${p.apellidos || ''}`.trim() || 'Sin Nombre',
        cargo: p.cargo || 'Empleado',
      })),
    );
  }

  async findAll(role: string, userId?: string) {
    const tareas = await this.prisma.tarea.findMany({
      orderBy: { creado_en: 'desc' },
      include: {
        usuario_tarea_id_creadorTousuario: {
          select: {
            usuario_detalle: { select: { nombres: true, apellidos: true } },
          },
        },
        usuario_tarea_id_empleadoTousuario: {
          select: {
            usuario_detalle: { select: { nombres: true, apellidos: true } },
          },
        },
        tarea_categoria: { select: { nombre: true } },
      },
    });

    return this.serializar(tareas);
  }

  async crear(dto: CrearTareaDto) {
    const tareasCreadas = await this.prisma.$transaction(
      dto.asignadosIds.map((idEmpleado) =>
        this.prisma.tarea.create({
          data: {
            titulo: dto.titulo,
            descripcion: dto.descripcion,
            id_creador: dto.creadorId ? BigInt(dto.creadorId) : null,
            id_empleado: BigInt(idEmpleado),
            prioridad: dto.prioridad ? dto.prioridad.toLowerCase() : 'media',
            fecha_vencimiento: dto.fechaVencimiento
              ? new Date(dto.fechaVencimiento)
              : null,
            estado: 'pendiente',
            progreso: 0,
          },
        }),
      ),
    );

    const tareasSerializadas = this.serializar(tareasCreadas);

    tareasSerializadas.forEach((tarea) => {
      this.tareasGateway.notificarCambio('INSERT', tarea);
    });

    return tareasSerializadas;
  }

  async iniciar(id: string) {
    const actualizada = await this.prisma.tarea.update({
      where: { id: BigInt(id) },
      data: { estado: 'en_progreso', progreso: 25 },
    });

    const tarea = this.serializar(actualizada);
    this.tareasGateway.notificarCambio('UPDATE', tarea);
    return tarea;
  }

  async entregar(id: string, dto: EntregarTareaDto) {
    const actualizada = await this.prisma.tarea.update({
      where: { id: BigInt(id) },
      data: { estado: 'en_revision', progreso: 90 },
    });

    const tarea = this.serializar(actualizada);
    this.tareasGateway.notificarCambio('UPDATE', tarea);
    return tarea;
  }

  async aprobar(id: string, comentario: string) {
    const actualizada = await this.prisma.tarea.update({
      where: { id: BigInt(id) },
      data: { estado: 'completada', progreso: 100 },
    });

    const tarea = this.serializar(actualizada);
    this.tareasGateway.notificarCambio('UPDATE', tarea);
    return tarea;
  }

  async devolver(id: string, comentario: string) {
    const actualizada = await this.prisma.tarea.update({
      where: { id: BigInt(id) },
      data: { estado: 'devuelta', progreso: 50 },
    });

    const tarea = this.serializar(actualizada);
    this.tareasGateway.notificarCambio('UPDATE', tarea);
    return tarea;
  }

  async cancelar(id: string) {
    const actualizada = await this.prisma.tarea.update({
      where: { id: BigInt(id) },
      data: { estado: 'cancelada' },
    });

    const tarea = this.serializar(actualizada);
    this.tareasGateway.notificarCambio('UPDATE', tarea);
    return tarea;
  }

  async eliminar(id: string) {
    await this.prisma.tarea.delete({ where: { id: BigInt(id) } });
    this.tareasGateway.notificarCambio('DELETE', { id });
    return { success: true, id };
  }
}