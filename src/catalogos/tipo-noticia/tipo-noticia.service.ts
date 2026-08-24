import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CatalogosGateway } from '../../common/catalogos-gateway/catalogos.gateway';

@Injectable()
export class TipoNoticiaService {
  constructor(
    private prisma: PrismaService,
    private gateway: CatalogosGateway,
  ) {}

  async findAll() {
    const items = await this.prisma.tipo_noticia.findMany({
      orderBy: { nombre: 'asc' },
    });
    return items.map((i) => ({
      id: i.id.toString(),
      nombre: i.nombre,
      activo: i.activo,
    }));
  }

  async create(dto: { nombre: string }) {
    try {
      const nuevo = await this.prisma.tipo_noticia.create({
        data: {
          nombre: dto.nombre,
        },
      });
      const item = {
        id: nuevo.id.toString(),
        nombre: nuevo.nombre,
        activo: nuevo.activo,
      };
      this.gateway.notificarCambio('tipo-noticia', 'creado', item);
      return item;
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2002') {
        throw new ConflictException(`El tipo '${dto.nombre}' ya existe.`);
      }
      throw error;
    }
  }

  async update(id: string, dto: { nombre?: string; activo?: boolean }) {
    try {
      const data: { nombre?: string; activo?: boolean } = {};
      if (dto.nombre !== undefined) data.nombre = dto.nombre;
      if (dto.activo !== undefined) data.activo = dto.activo;
      const actualizado = await this.prisma.tipo_noticia.update({
        where: { id: BigInt(id) },
        data,
      });
      const item = {
        id: actualizado.id.toString(),
        nombre: actualizado.nombre,
        activo: actualizado.activo,
      };
      this.gateway.notificarCambio('tipo-noticia', 'actualizado', item);
      return item;
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2025') {
        throw new NotFoundException(
          `Tipo de noticia con ID ${id} no encontrado`,
        );
      }
      if (err?.code === 'P2002') {
        throw new ConflictException(
          `Ya existe otro tipo con el nombre '${dto.nombre}'.`,
        );
      }
      throw error;
    }
  }

  async remove(id: string) {
    try {
      await this.prisma.tipo_noticia.delete({
        where: { id: BigInt(id) },
      });
      this.gateway.notificarCambio('tipo-noticia', 'eliminado', { id });
      return { message: 'Tipo de noticia eliminado correctamente' };
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2025') {
        throw new NotFoundException(
          `Tipo de noticia con ID ${id} no encontrado`,
        );
      }
      if (err?.code === 'P2003') {
        throw new ConflictException(
          'No se puede eliminar: hay noticias asignadas.',
        );
      }
      throw error;
    }
  }
}
