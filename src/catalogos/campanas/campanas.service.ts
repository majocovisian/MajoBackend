// src/catalogos/campanas/campanas.service.ts
import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class CampanasService {
  constructor(private prisma: PrismaService) {}

  async findAll() {
    const campanas = await this.prisma.campana.findMany({
      select: { id: true, nombre: true, descripcion: true },
      orderBy: { nombre: 'asc' },
    });

    // ✅ Conversión segura de BigInt a String
    return campanas.map((c) => ({
      id: c.id.toString(),
      nombre: c.nombre,
      descripcion: c.descripcion || undefined,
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

      return {
        id: nueva.id.toString(),
        nombre: nueva.nombre,
        descripcion: nueva.descripcion || undefined,
      };
    } catch (error: unknown) {
      const err = error as { code?: string };
      // P2002 = Unique constraint failed (nombre duplicado)
      if (err?.code === 'P2002') {
        throw new ConflictException(`La campaña '${dto.nombre}' ya existe.`);
      }
      throw error;
    }
  }

  async update(id: string, dto: { nombre: string; descripcion?: string }) {
    try {
      const actualizada = await this.prisma.campana.update({
        where: { id: BigInt(id) }, // ✅ Conversión explícita a BigInt
        data: {
          nombre: dto.nombre,
          descripcion: dto.descripcion || null,
        },
      });

      return {
        id: actualizada.id.toString(),
        nombre: actualizada.nombre,
        descripcion: actualizada.descripcion || undefined,
      };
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
