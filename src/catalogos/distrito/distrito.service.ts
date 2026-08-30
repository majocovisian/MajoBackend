import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CatalogosGateway } from '../../common/catalogos-gateway/catalogos.gateway';

@Injectable()
export class DistritoService {
  constructor(
    private prisma: PrismaService,
    private gateway: CatalogosGateway,
  ) {}

  async findAll() {
    const items = await this.prisma.distrito.findMany({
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
      const nuevo = await this.prisma.distrito.create({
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
      this.gateway.notificarCambio('distrito', 'creado', item);
      return item;
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2002') {
        throw new ConflictException(`El distrito '${dto.nombre}' ya existe.`);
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
      const actualizado = await this.prisma.distrito.update({
        where: { id: BigInt(id) },
        data,
      });
      const item = {
        id: actualizado.id.toString(),
        nombre: actualizado.nombre,
        activo: actualizado.activo,
      };
      this.gateway.notificarCambio('distrito', 'actualizado', item);
      return item;
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2025') {
        throw new NotFoundException(`Distrito con ID ${id} no encontrado`);
      }
      if (err?.code === 'P2002') {
        throw new ConflictException(
          `Ya existe otro distrito con el nombre '${dto.nombre}'.`,
        );
      }
      throw error;
    }
  }

  async remove(id: string) {
    try {
      await this.prisma.distrito.delete({
        where: { id: BigInt(id) },
      });
      this.gateway.notificarCambio('distrito', 'eliminado', { id });
      return { message: 'Distrito eliminado correctamente' };
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2025') {
        throw new NotFoundException(`Distrito con ID ${id} no encontrado`);
      }
      if (err?.code === 'P2003') {
        throw new ConflictException(
          'No se puede eliminar: hay usuarios registrados en este distrito.',
        );
      }
      throw error;
    }
  }
}
