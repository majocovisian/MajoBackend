import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CatalogosGateway } from '../../common/catalogos-gateway/catalogos.gateway';

@Injectable()
export class CampanasService {
  constructor(
    private prisma: PrismaService,
    private gateway: CatalogosGateway,
  ) {}

  async findAll() {
    const campanas = await this.prisma.campana.findMany({
      select: { id: true, nombre: true, descripcion: true, activo: true },
      orderBy: { nombre: 'asc' },
    });

    return campanas.map((c) => ({
      id: c.id.toString(),
      nombre: c.nombre,
      descripcion: c.descripcion || undefined,
      activo: c.activo,
    }));
  }

  async create(dto: { nombre: string; descripcion?: string }) {
    try {
      const nueva = await this.prisma.campana.create({
        data: {
          nombre: dto.nombre,
          descripcion: dto.descripcion || null,
        },
      });

      const item = {
        id: nueva.id.toString(),
        nombre: nueva.nombre,
        descripcion: nueva.descripcion || undefined,
        activo: nueva.activo,
      };

      this.gateway.notificarCambio('campanas', 'creado', item);

      return item;
    } catch (error: unknown) {
      const err = error as { code?: string };
      // P2002 = Unique constraint failed (nombre duplicado)
      if (err?.code === 'P2002') {
        throw new ConflictException(`La campaña '${dto.nombre}' ya existe.`);
      }
      throw error;
    }
  }

  async update(
    id: string,
    dto: { nombre?: string; descripcion?: string; activo?: boolean },
  ) {
    try {
      const data: {
        nombre?: string;
        descripcion?: string | null;
        activo?: boolean;
      } = {};

      if (dto.nombre !== undefined) data.nombre = dto.nombre;
      if (dto.descripcion !== undefined)
        data.descripcion = dto.descripcion || null;
      if (dto.activo !== undefined) data.activo = dto.activo;

      const actualizada = await this.prisma.campana.update({
        where: { id: BigInt(id) },
        data,
      });

      const item = {
        id: actualizada.id.toString(),
        nombre: actualizada.nombre,
        descripcion: actualizada.descripcion || undefined,
        activo: actualizada.activo,
      };

      this.gateway.notificarCambio('campanas', 'actualizado', item);

      return item;
    } catch (error: unknown) {
      const err = error as { code?: string };
      // P2025 = Record not found
      if (err?.code === 'P2025') {
        throw new NotFoundException(`Campaña con ID ${id} no encontrada`);
      }
      // P2002 = Nombre duplicado
      if (err?.code === 'P2002') {
        throw new ConflictException(
          `Ya existe otra campaña con el nombre '${dto.nombre}'.`,
        );
      }
      throw error;
    }
  }

  async remove(id: string) {
    try {
      await this.prisma.campana.delete({
        where: { id: BigInt(id) },
      });
      this.gateway.notificarCambio('campanas', 'eliminado', { id });
      return { message: 'Campaña eliminada correctamente' };
    } catch (error: unknown) {
      const err = error as { code?: string };
      // P2025 = No encontrado
      if (err?.code === 'P2025') {
        throw new NotFoundException(`Campaña con ID ${id} no encontrada`);
      }
      // P2003 = Foreign key constraint (tiene equipos asignados)
      if (err?.code === 'P2003') {
        throw new ConflictException(
          'No se puede eliminar: hay equipos asignados a esta campaña.',
        );
      }
      throw error;
    }
  }
}
