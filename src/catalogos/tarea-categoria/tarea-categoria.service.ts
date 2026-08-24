import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CatalogosGateway } from '../../common/catalogos-gateway/catalogos.gateway';

@Injectable()
export class TareaCategoriaService {
  constructor(
    private prisma: PrismaService,
    private gateway: CatalogosGateway,
  ) {}

  async findAll() {
    const items = await this.prisma.tarea_categoria.findMany({
      orderBy: { nombre: 'asc' },
    });
    return items.map((i) => ({
      id: i.id.toString(),
      nombre: i.nombre,
      descripcion: i.descripcion || undefined,
      activo: i.activo,
    }));
  }

  async create(dto: { nombre: string; descripcion?: string }) {
    try {
      const nuevo = await this.prisma.tarea_categoria.create({
        data: {
          nombre: dto.nombre,
          descripcion: dto.descripcion || null,
        },
      });
      const item = {
        id: nuevo.id.toString(),
        nombre: nuevo.nombre,
        descripcion: nuevo.descripcion || undefined,
        activo: nuevo.activo,
      };
      this.gateway.notificarCambio('tarea-categoria', 'creado', item);
      return item;
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2002') {
        throw new ConflictException(`La categoría '${dto.nombre}' ya existe.`);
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
      const actualizado = await this.prisma.tarea_categoria.update({
        where: { id: BigInt(id) },
        data,
      });
      const item = {
        id: actualizado.id.toString(),
        nombre: actualizado.nombre,
        descripcion: actualizado.descripcion || undefined,
        activo: actualizado.activo,
      };
      this.gateway.notificarCambio('tarea-categoria', 'actualizado', item);
      return item;
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2025') {
        throw new NotFoundException(`Categoría con ID ${id} no encontrada`);
      }
      if (err?.code === 'P2002') {
        throw new ConflictException(
          `Ya existe otra categoría con el nombre '${dto.nombre}'.`,
        );
      }
      throw error;
    }
  }

  async remove(id: string) {
    try {
      await this.prisma.tarea_categoria.delete({
        where: { id: BigInt(id) },
      });
      this.gateway.notificarCambio('tarea-categoria', 'eliminado', { id });
      return { message: 'Categoría eliminada correctamente' };
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2025') {
        throw new NotFoundException(`Categoría con ID ${id} no encontrada`);
      }
      if (err?.code === 'P2003') {
        throw new ConflictException(
          'No se puede eliminar: hay tareas asignadas.',
        );
      }
      throw error;
    }
  }
}
