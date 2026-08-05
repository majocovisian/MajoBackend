import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class TipoNoticiaService {
  constructor(private prisma: PrismaService) {}

  async findAll() {
    const items = await this.prisma.tipo_noticia.findMany({
      orderBy: { nombre: 'asc' },
    });
    return items.map((i) => ({ id: i.id.toString(), nombre: i.nombre }));
  }

  async create(dto: { nombre: string }) {
    try {
      const nuevo = await this.prisma.tipo_noticia.create({ data: dto });
      return { id: nuevo.id.toString(), nombre: nuevo.nombre };
    } catch (error: any) {
      if (error.code === 'P2002')
        throw new ConflictException(`El tipo '${dto.nombre}' ya existe.`);
      throw error;
    }
  }

  async update(id: string, dto: { nombre: string }) {
    try {
      const actualizado = await this.prisma.tipo_noticia.update({
        where: { id: BigInt(id) },
        data: dto,
      });
      return { id: actualizado.id.toString(), nombre: actualizado.nombre };
    } catch (error: any) {
      if (error.code === 'P2025')
        throw new NotFoundException('Tipo de noticia no encontrado');
      if (error.code === 'P2002')
        throw new ConflictException(`Ya existe otro tipo con ese nombre.`);
      throw error;
    }
  }

  async remove(id: string) {
    try {
      await this.prisma.tipo_noticia.delete({ where: { id: BigInt(id) } });
      return { message: 'Eliminado correctamente' };
    } catch (error: any) {
      if (error.code === 'P2025') throw new NotFoundException('No encontrado');
      if (error.code === 'P2003')
        throw new ConflictException(
          'No se puede eliminar: hay noticias asignadas.',
        );
      throw error;
    }
  }
}
