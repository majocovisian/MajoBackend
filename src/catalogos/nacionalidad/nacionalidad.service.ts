import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CatalogosGateway } from '../../common/catalogos-gateway/catalogos.gateway';

@Injectable()
export class NacionalidadService {
  constructor(
    private prisma: PrismaService,
    private gateway: CatalogosGateway,
  ) {}

  async findAll() {
    const items = await this.prisma.nacionalidad.findMany({
      orderBy: { nombre: 'asc' },
    });
    return items.map((i) => ({
      id: i.id.toString(),
      nombre: i.nombre,
      codigo_iso: i.codigo_iso || undefined,
      activo: i.activo,
    }));
  }

  async create(dto: { nombre: string; codigo_iso?: string }) {
    try {
      const nuevo = await this.prisma.nacionalidad.create({
        data: {
          nombre: dto.nombre,
          codigo_iso: dto.codigo_iso || null,
        },
      });
      const item = {
        id: nuevo.id.toString(),
        nombre: nuevo.nombre,
        codigo_iso: nuevo.codigo_iso || undefined,
        activo: nuevo.activo,
      };
      this.gateway.notificarCambio('nacionalidad', 'creado', item);
      return item;
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2002') {
        throw new ConflictException(
          `La nacionalidad '${dto.nombre}' ya existe.`,
        );
      }
      throw error;
    }
  }

  async update(
    id: string,
    dto: { nombre?: string; codigo_iso?: string; activo?: boolean },
  ) {
    try {
      const data: {
        nombre?: string;
        codigo_iso?: string | null;
        activo?: boolean;
      } = {};
      if (dto.nombre !== undefined) data.nombre = dto.nombre;
      if (dto.codigo_iso !== undefined)
        data.codigo_iso = dto.codigo_iso || null;
      if (dto.activo !== undefined) data.activo = dto.activo;
      const actualizado = await this.prisma.nacionalidad.update({
        where: { id: BigInt(id) },
        data,
      });
      const item = {
        id: actualizado.id.toString(),
        nombre: actualizado.nombre,
        codigo_iso: actualizado.codigo_iso || undefined,
        activo: actualizado.activo,
      };
      this.gateway.notificarCambio('nacionalidad', 'actualizado', item);
      return item;
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2025') {
        throw new NotFoundException(`Nacionalidad con ID ${id} no encontrada`);
      }
      if (err?.code === 'P2002') {
        throw new ConflictException(
          `Ya existe otra nacionalidad con el nombre '${dto.nombre}'.`,
        );
      }
      throw error;
    }
  }

  async remove(id: string) {
    try {
      await this.prisma.nacionalidad.delete({
        where: { id: BigInt(id) },
      });
      this.gateway.notificarCambio('nacionalidad', 'eliminado', { id });
      return { message: 'Nacionalidad eliminada correctamente' };
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2025') {
        throw new NotFoundException(`Nacionalidad con ID ${id} no encontrada`);
      }
      if (err?.code === 'P2003') {
        throw new ConflictException(
          'No se puede eliminar: hay empleados asignados.',
        );
      }
      throw error;
    }
  }
}
