import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CatalogosGateway } from '../../common/catalogos-gateway/catalogos.gateway';

@Injectable()
export class InstitutoService {
  constructor(
    private prisma: PrismaService,
    private gateway: CatalogosGateway,
  ) {}

  async findAll() {
    const items = await this.prisma.instituto.findMany({
      orderBy: { nombre: 'asc' },
    });
    return items.map((i) => ({
      id: i.id.toString(),
      nombre: i.nombre,
      activo: i.activo,
    }));
  }

  async create(dto: { nombre: string; activo?: boolean }) {
    try {
      const nuevo = await this.prisma.instituto.create({
        data: {
          nombre: dto.nombre,
          activo: dto.activo ?? true,
        },
      });
      const item = {
        id: nuevo.id.toString(),
        nombre: nuevo.nombre,
        activo: nuevo.activo,
      };
      this.gateway.notificarCambio('instituto', 'creado', item);
      return item;
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2002') {
        throw new ConflictException(`El instituto '${dto.nombre}' ya existe.`);
      }
      throw error;
    }
  }

  async update(id: string, dto: { nombre?: string; activo?: boolean }) {
    try {
      const data: {
        nombre?: string;
        activo?: boolean;
      } = {};
      if (dto.nombre !== undefined) data.nombre = dto.nombre;
      if (dto.activo !== undefined) data.activo = dto.activo;
      const actualizado = await this.prisma.instituto.update({
        where: { id: BigInt(id) },
        data,
      });
      const item = {
        id: actualizado.id.toString(),
        nombre: actualizado.nombre,
        activo: actualizado.activo,
      };
      this.gateway.notificarCambio('instituto', 'actualizado', item);
      return item;
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2025') {
        throw new NotFoundException(`Instituto con ID ${id} no encontrado`);
      }
      if (err?.code === 'P2002') {
        throw new ConflictException(
          `Ya existe otro instituto con el nombre '${dto.nombre}'.`,
        );
      }
      throw error;
    }
  }

  async remove(id: string) {
    try {
      await this.prisma.instituto.delete({
        where: { id: BigInt(id) },
      });
      this.gateway.notificarCambio('instituto', 'eliminado', { id });
      return { message: 'Instituto eliminado correctamente' };
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2025') {
        throw new NotFoundException(`Instituto con ID ${id} no encontrado`);
      }
      if (err?.code === 'P2003') {
        throw new ConflictException(
          'No se puede eliminar: hay carreras o practicantes registrados en este instituto.',
        );
      }
      throw error;
    }
  }
}
