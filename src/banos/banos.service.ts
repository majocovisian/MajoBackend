// src/banos/banos.service.ts
import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateBanoDto } from './dto/create-bano.dto';
import { UpdateBanoDto } from './dto/update-bano.dto';

@Injectable()
export class BanosService {
  constructor(private prisma: PrismaService) {}

  async findAll() {
    const banos = await this.prisma.bano.findMany({
      orderBy: { creado_en: 'desc' },
    });

    // Mapeamos para incluir usuario actual y convertir BigInt a String
    return Promise.all(
      banos.map(async (b) => {
        let usuarioActual: string | null = null;

        if (b.estado === 'ocupado') {
          // Buscamos el turno activo e incluimos los detalles del empleado
          const turnoActivo = await this.prisma.bano_turno.findFirst({
            where: { id_bano: b.id, hora_fin: null },
            include: {
              usuario: {
                include: { usuario_detalle: true },
              },
            },
          });

          if (turnoActivo?.usuario?.usuario_detalle) {
            const detalle = turnoActivo.usuario.usuario_detalle;
            usuarioActual = `${detalle.nombres} ${detalle.apellidos}`;
          } else if (turnoActivo?.usuario) {
            // Fallback si no hay detalle pero sí usuario base
            usuarioActual = turnoActivo.usuario.correo_empresarial || 'Usuario';
          }
        }

        return {
          id: b.id.toString(),
          nombre: b.nombre,
          estado: b.estado || 'disponible',
          usuarioActual,
          imagenUrl: b.url_imagen,
          piso: b.piso,
          creado_en: b.creado_en?.toISOString(),
        };
      }),
    );
  }

  async create(data: CreateBanoDto) {
    const nuevo = await this.prisma.bano.create({
      data: {
        nombre: data.nombre,
        piso: data.piso,
        url_imagen: data.url_imagen || null,
        estado: 'disponible',
      },
    });

    return {
      id: nuevo.id.toString(),
      nombre: nuevo.nombre,
      estado: nuevo.estado,
      imagenUrl: nuevo.url_imagen,
      piso: nuevo.piso,
    };
  }

  async update(id: string, data: UpdateBanoDto) {
    const bano = await this.prisma.bano.findUnique({
      where: { id: BigInt(id) },
    });
    if (!bano) throw new NotFoundException('Baño no encontrado');

    const actualizado = await this.prisma.bano.update({
      where: { id: BigInt(id) },
      data: {
        ...(data.nombre && { nombre: data.nombre }),
        ...(data.piso && { piso: data.piso }),
        ...(data.url_imagen !== undefined && { url_imagen: data.url_imagen }),
        ...(data.estado && { estado: data.estado }),
      },
    });

    return {
      id: actualizado.id.toString(),
      nombre: actualizado.nombre,
      estado: actualizado.estado,
      imagenUrl: actualizado.url_imagen,
      piso: actualizado.piso,
    };
  }

  async ocuparBano(banoId: string, empleadoId: string) {
    const idBigInt = BigInt(banoId);
    const empBigInt = BigInt(empleadoId);

    // Verificar que no haya otro turno activo para este empleado
    const turnoExistente = await this.prisma.bano_turno.findFirst({
      where: { id_empleado: empBigInt, hora_fin: null },
    });

    if (turnoExistente) {
      throw new ConflictException('Ya tienes un baño ocupado actualmente');
    }

    // Transacción atómica: Crear turno + Actualizar estado
    const [turno] = await this.prisma.$transaction([
      this.prisma.bano_turno.create({
        data: {
          id_bano: idBigInt,
          id_empleado: empBigInt,
          fecha: new Date(),
          hora_inicio: new Date(),
        },
      }),
      this.prisma.bano.update({
        where: { id: idBigInt },
        data: { estado: 'ocupado' },
      }),
    ]);

    return { success: true, turnoId: turno.id.toString() };
  }

  // src/banos/banos.service.ts

  async liberarBano(banoId: string, empleadoId?: string) {
    const idBigInt = BigInt(banoId);
    const now = new Date();

    // Buscar turno activo: Prioriza empleado si se pasa, sino cualquiera en el baño
    const whereClause = empleadoId
      ? { id_bano: idBigInt, id_empleado: BigInt(empleadoId), hora_fin: null }
      : { id_bano: idBigInt, hora_fin: null };

    const turnoActivo = await this.prisma.bano_turno.findFirst({
      where: whereClause,
    });

    if (!turnoActivo) {
      throw new ConflictException(
        'No hay turno activo para liberar en este baño',
      );
    }

    const duracionSegundos = Math.floor(
      (now.getTime() - turnoActivo.hora_inicio.getTime()) / 1000,
    );

    // Normalizar fecha a inicio del día
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);

    // Transacción atómica
    await this.prisma.$transaction([
      this.prisma.bano_turno.update({
        where: { id: turnoActivo.id },
        data: { hora_fin: now, duracion: duracionSegundos },
      }),
      this.prisma.bano.update({
        where: { id: idBigInt },
        data: { estado: 'disponible' },
      }),
    ]);

    // Acumular en bano_diario (solo si hay empleado válido)
    if (turnoActivo.id_empleado) {
      const diarioExistente = await this.prisma.bano_diario.findUnique({
        where: {
          id_empleado_fecha: {
            id_empleado: turnoActivo.id_empleado,
            fecha: hoy,
          },
        },
      });

      if (diarioExistente) {
        await this.prisma.bano_diario.update({
          where: { id: diarioExistente.id },
          data: {
            tiempo_total: { increment: duracionSegundos },
            exceso: {
              increment: duracionSegundos > 300 ? duracionSegundos - 300 : 0,
            },
          },
        });
      } else {
        await this.prisma.bano_diario.create({
          data: {
            id_empleado: turnoActivo.id_empleado,
            fecha: hoy,
            tiempo_total: duracionSegundos,
            exceso: duracionSegundos > 300 ? duracionSegundos - 300 : 0,
          },
        });
      }
    }

    return { success: true, duracion: duracionSegundos };
  }

  async mantenimientoBano(banoId: string) {
    const idBigInt = BigInt(banoId);

    // Verificar que no haya turnos activos antes de poner en mantenimiento
    const turnoActivo = await this.prisma.bano_turno.findFirst({
      where: { id_bano: idBigInt, hora_fin: null },
    });

    if (turnoActivo) {
      throw new ConflictException(
        'No se puede poner en mantenimiento: hay un turno activo',
      );
    }

    await this.prisma.bano.update({
      where: { id: idBigInt },
      data: { estado: 'mantenimiento' },
    });

    return { success: true };
  }
}
