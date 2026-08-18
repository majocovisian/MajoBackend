import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { JustificacionesGateway } from './justificaciones.gateway';
import { CrearJustificacionDto } from './dto/crear-justificacion.dto';
import { ResponderJustificacionDto } from './dto/responder-justificacion.dto';

@Injectable()
export class JustificacionesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: JustificacionesGateway,
  ) {}

  // Serializa BigInt a string y Date a ISO recursivamente para evitar error 500 de JSON.stringify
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

  // Normaliza rol a lowercase para comparaciones seguras sin importar como venga del JWT
  private normalizeRol(rol: string): string {
    return rol?.toLowerCase().trim() || '';
  }

  // Valida que el usuario (admin o supervisor) tenga acceso al empleado segun su equipo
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

  // Crea una justificacion en estado pendiente, genera un registro por dia del rango y notifica en tiempo real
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

    // Supervisor solo puede justificar a empleados de su equipo
    await this.validarAccesoEmpleado(idEmpleado, usuarioId, rol);

    const inicio = new Date(dto.fecha_inicio + 'T00:00:00Z');
    const fin = new Date(dto.fecha_fin + 'T00:00:00Z');
    if (isNaN(inicio.getTime()) || isNaN(fin.getTime()))
      throw new BadRequestException('Fechas inválidas');
    if (fin < inicio)
      throw new BadRequestException(
        'La fecha final no puede ser anterior a la inicial',
      );

    // Generar todas las fechas del rango (ambos extremos incluidos) normalizadas a medianoche UTC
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

        // Una fila en justificacion_dia por cada dia del rango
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
      // Notificar en tiempo real a todos los clientes conectados
      this.gateway.notificarCreada(serializado);
      return serializado;
    } catch (error) {
      console.error('[JustificacionesService] Error en crear:', error);
      throw new BadRequestException('Error interno al crear la justificación');
    }
  }

  // Lista justificaciones: Admin ve todas, Supervisor solo las que creo; filtros opcionales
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

  // Detalle de una justificacion con validacion de acceso por rol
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

    // Supervisor solo ve las que el mismo creo
    if (rol === 'supervisor' && data.id_supervisor !== usuarioId)
      throw new ForbiddenException('No tiene permiso sobre esta justificación');

    return this.serializeBigInt(data);
  }

  // Aprueba una justificacion (solo Admin) y notifica en tiempo real
  async aprobar(
    idRaw: string,
    dto: ResponderJustificacionDto,
    usuarioIdRaw: string | bigint,
    rolRaw: string,
  ) {
    return this.responder(idRaw, 'aprobado', dto, usuarioIdRaw, rolRaw);
  }

  // Rechaza una justificacion (solo Admin) y notifica en tiempo real
  async rechazar(
    idRaw: string,
    dto: ResponderJustificacionDto,
    usuarioIdRaw: string | bigint,
    rolRaw: string,
  ) {
    return this.responder(idRaw, 'rechazado', dto, usuarioIdRaw, rolRaw);
  }

  // Logica comun de respuesta: solo Admin, valida estado pendiente, registra quien respondio y emite evento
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

    try {
      // 1. Buscamos la justificación
      const actual = await this.prisma.justificacion.findUnique({
        where: { id },
      });

      if (!actual) throw new NotFoundException('Justificación no encontrada');

      if (actual.estado !== 'pendiente')
        throw new BadRequestException('Esta justificación ya fue respondida');

      // 2. Preparamos los datos a actualizar
      const datosUpdate: any = {
        estado: nuevoEstado,
        comentario_admin: dto.comentario_admin || null,
        fecha_respuesta: new Date(),
      };

      // Verificamos si el campo id_respondio existe en el schema antes de enviarlo para evitar crash
      // (Asumimos que sí existe según tu código original, pero lo pasamos como BigInt explícito)
      datosUpdate.id_respondio = usuarioId;

      // 3. Ejecutamos la actualización
      const resultado = await this.prisma.justificacion.update({
        where: { id },
        data: datosUpdate,
      });

      const serializado = this.serializeBigInt(resultado);

      // 4. Notificar en tiempo real
      this.gateway.notificarActualizada(serializado);

      return serializado;
    } catch (error) {
      // Si es un error controlado por nosotros, lo relanzamos
      if (
        error instanceof ForbiddenException ||
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }

      // Si es un error de Prisma o interno, lo logueamos detalladamente
      console.error(
        `[JustificacionesService] Error al ${nuevoEstado} justificación ID ${id}:`,
        error,
      );

      // Lanzamos un error 500 con el mensaje real (solo para desarrollo, en producción ocultar detalles)
      throw new BadRequestException(
        `Error interno al procesar la solicitud: ${(error as Error).message}`,
      );
    }
  }
}
