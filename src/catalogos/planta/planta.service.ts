import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CatalogosGateway } from '../../common/catalogos-gateway/catalogos.gateway';

@Injectable()
export class PlantaService {
  constructor(
    private prisma: PrismaService,
    private gateway: CatalogosGateway,
  ) {}

  async findAll() {
    const items = await this.prisma.planta.findMany({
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
      const nuevo = await this.prisma.planta.create({
        data: {
          nombre: dto.nombre,
        },
      });
      const item = {
        id: nuevo.id.toString(),
        nombre: nuevo.nombre,
        activo: nuevo.activo,
      };
      this.gateway.notificarCambio('planta', 'creado', item);
      return item;
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2002') {
        throw new ConflictException(`La planta '${dto.nombre}' ya existe.`);
      }
      throw error;
    }
  }

  async update(id: string, dto: { nombre?: string; activo?: boolean }) {
    try {
      const data: { nombre?: string; activo?: boolean } = {};
      if (dto.nombre !== undefined) data.nombre = dto.nombre;
      if (dto.activo !== undefined) data.activo = dto.activo;
      const actualizado = await this.prisma.planta.update({
        where: { id: BigInt(id) },
        data,
      });
      const item = {
        id: actualizado.id.toString(),
        nombre: actualizado.nombre,
        activo: actualizado.activo,
      };
      this.gateway.notificarCambio('planta', 'actualizado', item);
      return item;
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2025') {
        throw new NotFoundException(
          `Planta con ID ${id} no encontrado`,
        );
      }
      if (err?.code === 'P2002') {
        throw new ConflictException(
          `Ya existe otra planta con el nombre '${dto.nombre}'.`,
        );
      }
      throw error;
    }
  }

  async remove(id: string) {
    try {
      await this.prisma.planta.delete({
        where: { id: BigInt(id) },
      });
      this.gateway.notificarCambio('planta', 'eliminado', { id });
      return { message: 'Planta eliminado correctamente' };
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2025') {
        throw new NotFoundException(
          `Planta con ID ${id} no encontrado`,
        );
      }
      if (err?.code === 'P2003') {
        throw new ConflictException(
          'No se puede eliminar: hay baños asignados.',
        );
      }
      throw error;
    }
  }
}
