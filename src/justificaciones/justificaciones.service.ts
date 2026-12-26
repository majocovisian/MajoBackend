import { guardarNotificacion } from '../core/common/notificaciones';
import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { unlink } from 'fs/promises';
import { basename, join } from 'path';
import { PrismaService } from '../core/prisma/prisma.service';
import { JustificacionesGateway } from './justificaciones.gateway';
import { CrearJustificacionDto } from './dto/crear-justificacion.dto';
import { ResponderJustificacionDto } from './dto/responder-justificacion.dto';

@Injectable()
export class JustificacionesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: JustificacionesGateway,
  ) {}

  private serializeBigInt(obj: any): any {
    if (obj === null || obj === undefined) return obj;
    if (typeof obj === 'bigint') return obj.toString();
    if (obj instanceof Date) return obj.toISOString();
    if (Array.isArray(obj))
      return obj.map((item) => this.serializeBigInt(item));
    if (typeof obj === 'object') {
      return Object.keys(obj).reduce((acc, key) => {
        acc[key] = this.serializeBigInt(obj[key]);
        return acc;
      }, {} as any);
    }
    return obj;
  }

  private normalizeRol(rol: string): string {
    return rol?.toLowerCase().trim() || '';
  }

  private async validarAccesoEmpleado(
    idEmpleado: bigint,
    idUsuario: bigint,
    rol: string,
  ) {
    if (rol === 'admin') return true;
    const equipos = await this.prisma.equipo.findMany({
      where: { supervisor_id: idUsuario },
      select: { id: true },
    });
    const equipoIds = equipos.map((e) => e.id);
    const esMiembro = await this.prisma.equipo_miembro.findFirst({
      where: { id_empleado: idEmpleado, id_equipo: { in: equipoIds } },
    });
    if (!esMiembro)
      throw new ForbiddenException('No tiene permiso sobre este empleado');
    return true;
  }

  async crear(
    dto: CrearJustificacionDto,
    archivo: Express.Multer.File | undefined,
    usuarioIdRaw: string | bigint,
    rolRaw: string,
  ) {
    const usuarioId = BigInt(usuarioIdRaw);
    const rol = this.normalizeRol(rolRaw);
    const idEmpleado = BigInt(dto.id_empleado);

    if (rol !== 'admin' && rol !== 'supervisor')
      throw new ForbiddenException(
        'No tiene permisos para crear justificaciones',
      );

    await this.validarAccesoEmpleado(idEmpleado, usuarioId, rol);

    const inicioHoy = new Date();
    inicioHoy.setHours(0, 0, 0, 0);
    const inicioManana = new Date(inicioHoy);
    inicioManana.setDate(inicioManana.getDate() + 1);
    const justificacionesHoy = await this.prisma.justificacion.count({
      where: {
        id_supervisor: usuarioId,
        creado_en: { gte: inicioHoy, lt: inicioManana },
      },
    });
    if (justificacionesHoy >= 15) {
      throw new BadRequestException(
        'Has alcanzado el límite de 15 justificaciones por día.',
      );
    }

    const inicio = new Date(dto.fecha_inicio + 'T00:00:00Z');
    const fin = new Date(dto.fecha_fin + 'T00:00:00Z');

    if (isNaN(inicio.getTime()) || isNaN(fin.getTime()))
      throw new BadRequestException('Fechas inválidas');
    if (fin < inicio)
      throw new BadRequestException(
        'La fecha final no puede ser anterior a la inicial',
      );

    const diasRango: Date[] = [];
    for (let d = new Date(inicio); d <= fin; d.setUTCDate(d.getUTCDate() + 1)) {
      diasRango.push(
        new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())),
      );
    }

    try {
      const resultado = await this.prisma.$transaction(async (tx) => {
        const justificacion = await tx.justificacion.create({
          data: {
            id_supervisor: usuarioId,
            id_empleado: idEmpleado,
            tipo_justificacion: dto.tipo_justificacion,
            fecha_inicio: inicio,
            fecha_fin: fin,
            motivo: dto.motivo,
            archivo_nombre: archivo?.originalname ?? null,
            archivo_ruta: archivo
              ? `/uploads/justificaciones/${archivo.filename}`
              : null,
            estado: 'pendiente',
          },
        });

        if (diasRango.length > 0) {
          await tx.justificacion_dia.createMany({
            data: diasRango.map((fecha) => ({
              id_justificacion: justificacion.id,
              fecha,
            })),
            skipDuplicates: true,
          });
        }

        return justificacion;
      });

      const serializado = this.serializeBigInt(resultado);
      this.gateway.notificarCreada(serializado);
      const administradores = await this.prisma.usuario_detalle.findMany({
        where: {
          rol: { nombre: { contains: 'admin', mode: 'insensitive' } },
        },
        select: { id_empleado: true },
      });
      const autor = await this.prisma.usuario_detalle.findFirst({
        where: { id_empleado: BigInt(serializado.id_empleado) },
        select: { nombres: true, apellidos: true },
      });
      await guardarNotificacion(
        this.prisma,
        administradores.map((admin) => admin.id_empleado),
        {
          titulo: 'JUSTIFICACIÓN SUBIDA',
          descripcion: `${`${autor?.nombres ?? ''} ${autor?.apellidos ?? ''}`.trim() || 'Un empleado'} registró una justificación para revisión.`,
          href: '/justificaciones',
        },
      );
      administradores.forEach((admin) =>
        this.gateway.notificarNotificacion('subida', serializado, admin.id_empleado.toString()),
      );
      return serializado;
    } catch (error) {
      console.error('[JustificacionesService] Error en crear:', error);
      throw new BadRequestException('Error interno al crear la justificación');
    }
  }

  async listar(
    usuarioIdRaw: string | bigint,
    rolRaw: string,
    filtros?: { estado?: string; id_empleado?: string },
  ) {
    const usuarioId = BigInt(usuarioIdRaw);
    const rol = this.normalizeRol(rolRaw);
    const where: any = {};

    if (rol === 'supervisor') where.id_supervisor = usuarioId;
    if (filtros?.estado) where.estado = filtros.estado;
    if (filtros?.id_empleado) where.id_empleado = BigInt(filtros.id_empleado);

    const data = await this.prisma.justificacion.findMany({
      where,
      include: {
        usuario_justificacion_id_empleadoTousuario: {
          include: {
            usuario_detalle: { select: { nombres: true, apellidos: true } },
          },
        },
        usuario_justificacion_id_supervisorTousuario: {
          include: {
            usuario_detalle: { select: { nombres: true, apellidos: true } },
          },
        },
        justificacion_dia: {
          select: { fecha: true },
          orderBy: { fecha: 'asc' },
        },
      },
      orderBy: { creado_en: 'desc' },
    });

    return this.serializeBigInt(data);
  }

  async obtenerUna(
    idRaw: string,
    usuarioIdRaw: string | bigint,
    rolRaw: string,
  ) {
    const id = BigInt(idRaw);
    const usuarioId = BigInt(usuarioIdRaw);
    const rol = this.normalizeRol(rolRaw);

    const data = await this.prisma.justificacion.findUnique({
      where: { id },
      include: {
        usuario_justificacion_id_empleadoTousuario: {
          include: {
            usuario_detalle: { select: { nombres: true, apellidos: true } },
          },
        },
        justificacion_dia: {
          select: { fecha: true },
          orderBy: { fecha: 'asc' },
        },
      },
    });

    if (!data) throw new NotFoundException('Justificación no encontrada');
    if (rol === 'supervisor' && data.id_supervisor !== usuarioId)
      throw new ForbiddenException('No tiene permiso sobre esta justificación');

    return this.serializeBigInt(data);
  }

  async aprobar(
    idRaw: string,
    dto: ResponderJustificacionDto,
    usuarioIdRaw: string | bigint,
    rolRaw: string,
  ) {
    return this.responder(idRaw, 'aprobado', dto, usuarioIdRaw, rolRaw);
  }

  async rechazar(
    idRaw: string,
    dto: ResponderJustificacionDto,
    usuarioIdRaw: string | bigint,
    rolRaw: string,
  ) {
    return this.responder(idRaw, 'rechazado', dto, usuarioIdRaw, rolRaw);
  }

  async eliminar(idRaw: string, rolRaw: string) {
    if (this.normalizeRol(rolRaw) !== 'admin')
      throw new ForbiddenException('Solo el administrador puede eliminar');

    const id = BigInt(idRaw);
    const actual = await this.prisma.justificacion.findUnique({ where: { id } });
    if (!actual) throw new NotFoundException('Justificación no encontrada');

    await this.prisma.$transaction(async (tx) => {
      await tx.justificacion_dia.deleteMany({ where: { id_justificacion: id } });
      await tx.justificacion.delete({ where: { id } });
    });

    if (actual.archivo_ruta) {
      await unlink(
        join(process.cwd(), 'uploads', 'justificaciones', basename(actual.archivo_ruta)),
      ).catch(() => undefined);
    }

    this.gateway.notificarEliminada(idRaw);
    return { ok: true };
  }

  private async responder(
    idRaw: string,
    nuevoEstado: 'aprobado' | 'rechazado',
    dto: ResponderJustificacionDto,
    usuarioIdRaw: string | bigint,
    rolRaw: string,
  ) {
    const id = BigInt(idRaw);
    const usuarioId = BigInt(usuarioIdRaw);
    const rol = this.normalizeRol(rolRaw);

    if (rol !== 'admin')
      throw new ForbiddenException(
        'Solo el administrador puede aprobar o rechazar',
      );

    const actual = await this.prisma.justificacion.findUnique({
      where: { id },
    });

    if (!actual) throw new NotFoundException('Justificación no encontrada');
    if (actual.estado === nuevoEstado)
      throw new BadRequestException(
        `Esta justificación ya está ${nuevoEstado === 'aprobado' ? 'aprobada' : 'rechazada'}`,
      );

    const resultado = await this.prisma.justificacion.update({
      where: { id },
      data: {
        estado: nuevoEstado,
        comentario_admin: dto.comentario_admin || null,
        fecha_respuesta: new Date(),
        id_respondio: usuarioId,
      },
    });

    const serializado = this.serializeBigInt(resultado);
    this.gateway.notificarActualizada(serializado);
    await guardarNotificacion(this.prisma, [actual.id_supervisor], {
      titulo: nuevoEstado === 'aprobado' ? 'JUSTIFICACIÓN APROBADA' : 'JUSTIFICACIÓN DESAPROBADA',
      descripcion: `La justificación fue ${nuevoEstado === 'aprobado' ? 'aprobada' : 'desaprobada'} por administración.`,
      href: '/justificaciones',
    });
    this.gateway.notificarNotificacion(
      nuevoEstado === 'aprobado' ? 'aprobada' : 'rechazada',
      serializado,
      actual.id_supervisor.toString(),
    );
    return serializado;
  }
}
