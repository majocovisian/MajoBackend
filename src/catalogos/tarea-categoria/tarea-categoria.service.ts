import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class TareaCategoriaService {
  constructor(private prisma: PrismaService) {}

  async findAll() {
    const items = await this.prisma.tarea_categoria.findMany({
      orderBy: { nombre: 'asc' },
    });
    return items.map((i) => ({
      id: i.id.toString(),
      nombre: i.nombre,
      descripcion: i.descripcion || undefined,
    }));
  }

  async create(dto: { nombre: string; descripcion?: string }) {
    try {
      const nuevo = await this.prisma.tarea_categoria.create({ data: dto });
      return {
        id: nuevo.id.toString(),
        nombre: nuevo.nombre,
        descripcion: nuevo.descripcion || undefined,
      };
    } catch (error: any) {
      if (error.code === 'P2002')
        throw new ConflictException(`La categoría '${dto.nombre}' ya existe.`);
      throw error;
    }
  }

  async update(id: string, dto: { nombre: string; descripcion?: string }) {
    try {
      const actualizado = await this.prisma.tarea_categoria.update({
        where: { id: BigInt(id) },
        data: dto,
      });
      return {
        id: actualizado.id.toString(),
        nombre: actualizado.nombre,
        descripcion: actualizado.descripcion || undefined,
      };
    } catch (error: any) {
      if (error.code === 'P2025')
        throw new NotFoundException('Categoría no encontrada');
      if (error.code === 'P2002')
        throw new ConflictException(`Ya existe otra categoría con ese nombre.`);
      throw error;
    }
  }

  async remove(id: string) {
    try {
      await this.prisma.tarea_categoria.delete({ where: { id: BigInt(id) } });
      return { message: 'Eliminado correctamente' };
    } catch (error: any) {
      if (error.code === 'P2025') throw new NotFoundException('No encontrado');
      if (error.code === 'P2003')
        throw new ConflictException(
          'No se puede eliminar: hay tareas asignadas.',
        );
      throw error;
    }
  }
}
