import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class NacionalidadService {
  constructor(private prisma: PrismaService) {}

  async findAll() {
    const items = await this.prisma.nacionalidad.findMany({
      orderBy: { nombre: 'asc' },
    });
    return items.map((i) => ({
      id: i.id.toString(),
      nombre: i.nombre,
      codigo_iso: i.codigo_iso || undefined,
    }));
  }

  async create(dto: { nombre: string; codigo_iso?: string }) {
    try {
      const nuevo = await this.prisma.nacionalidad.create({ data: dto });
      return {
        id: nuevo.id.toString(),
        nombre: nuevo.nombre,
        codigo_iso: nuevo.codigo_iso || undefined,
      };
    } catch (error: any) {
      if (error.code === 'P2002')
        throw new ConflictException(
          `La nacionalidad '${dto.nombre}' ya existe.`,
        );
      throw error;
    }
  }

  async update(id: string, dto: { nombre: string; codigo_iso?: string }) {
    try {
      const actualizado = await this.prisma.nacionalidad.update({
        where: { id: BigInt(id) },
        data: dto,
      });
      return {
        id: actualizado.id.toString(),
        nombre: actualizado.nombre,
        codigo_iso: actualizado.codigo_iso || undefined,
      };
    } catch (error: any) {
      if (error.code === 'P2025')
        throw new NotFoundException('Nacionalidad no encontrada');
      if (error.code === 'P2002')
        throw new ConflictException(
          `Ya existe otra nacionalidad con ese nombre.`,
        );
      throw error;
    }
  }

  async remove(id: string) {
    try {
      await this.prisma.nacionalidad.delete({ where: { id: BigInt(id) } });
      return { message: 'Eliminado correctamente' };
    } catch (error: any) {
      if (error.code === 'P2025') throw new NotFoundException('No encontrado');
      if (error.code === 'P2003')
        throw new ConflictException(
          'No se puede eliminar: hay empleados asignados.',
        );
      throw error;
    }
  }
}
