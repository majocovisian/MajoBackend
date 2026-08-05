import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class DocIdentidadService {
  constructor(private prisma: PrismaService) {}

  async findAll() {
    const items = await this.prisma.doc_identidad.findMany({
      orderBy: { nombre: 'asc' },
    });
    return items.map((i) => ({
      id: i.id.toString(),
      nombre: i.nombre,
      cantidad_caracteres: i.cantidad_caracteres || undefined,
    }));
  }

  async create(dto: { nombre: string; cantidad_caracteres?: number }) {
    try {
      const nuevo = await this.prisma.doc_identidad.create({ data: dto });
      return {
        id: nuevo.id.toString(),
        nombre: nuevo.nombre,
        cantidad_caracteres: nuevo.cantidad_caracteres || undefined,
      };
    } catch (error: any) {
      if (error.code === 'P2002')
        throw new ConflictException(`El documento '${dto.nombre}' ya existe.`);
      throw error;
    }
  }

  async update(
    id: string,
    dto: { nombre: string; cantidad_caracteres?: number },
  ) {
    try {
      const actualizado = await this.prisma.doc_identidad.update({
        where: { id: BigInt(id) },
        data: dto,
      });
      return {
        id: actualizado.id.toString(),
        nombre: actualizado.nombre,
        cantidad_caracteres: actualizado.cantidad_caracteres || undefined,
      };
    } catch (error: any) {
      if (error.code === 'P2025')
        throw new NotFoundException('Documento no encontrado');
      if (error.code === 'P2002')
        throw new ConflictException(`Ya existe otro documento con ese nombre.`);
      throw error;
    }
  }

  async remove(id: string) {
    try {
      await this.prisma.doc_identidad.delete({ where: { id: BigInt(id) } });
      return { message: 'Eliminado correctamente' };
    } catch (error: any) {
      if (error.code === 'P2025') throw new NotFoundException('No encontrado');
      if (error.code === 'P2003')
        throw new ConflictException(
          'No se puede eliminar: hay identidades registradas.',
        );
      throw error;
    }
  }
}
