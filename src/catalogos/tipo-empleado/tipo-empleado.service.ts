import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class TipoEmpleadoService {
  constructor(private prisma: PrismaService) {}

  async findAll() {
    const items = await this.prisma.tipo_empleado.findMany({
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
      const nuevo = await this.prisma.tipo_empleado.create({ data: dto });
      return {
        id: nuevo.id.toString(),
        nombre: nuevo.nombre,
        descripcion: nuevo.descripcion || undefined,
      };
    } catch (error: any) {
      if (error.code === 'P2002')
        throw new ConflictException(`El tipo '${dto.nombre}' ya existe.`);
      throw error;
    }
  }

  async update(id: string, dto: { nombre: string; descripcion?: string }) {
    try {
      const actualizado = await this.prisma.tipo_empleado.update({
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
        throw new NotFoundException('Tipo de empleado no encontrado');
      if (error.code === 'P2002')
        throw new ConflictException(
          `Ya existe otro tipo con el nombre '${dto.nombre}'.`,
        );
      throw error;
    }
  }

  async remove(id: string) {
    try {
      await this.prisma.tipo_empleado.delete({ where: { id: BigInt(id) } });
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
