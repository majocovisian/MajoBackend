import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CatalogosGateway } from '../../common/catalogos-gateway/catalogos.gateway';

@Injectable()
export class RolesService {
  constructor(
    private prisma: PrismaService,
    private gateway: CatalogosGateway,
  ) {}

  async findAll() {
    const items = await this.prisma.rol.findMany({
      select: { id: true, nombre: true, descripcion: true, activo: true },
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
      const nuevo = await this.prisma.rol.create({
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
      this.gateway.notificarCambio('roles', 'creado', item);
      return item;
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2002') {
        throw new ConflictException(`El rol '${dto.nombre}' ya existe.`);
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
      const actualizado = await this.prisma.rol.update({
        where: { id: BigInt(id) },
        data,
      });
      const item = {
        id: actualizado.id.toString(),
        nombre: actualizado.nombre,
        descripcion: actualizado.descripcion || undefined,
        activo: actualizado.activo,
      };
      this.gateway.notificarCambio('roles', 'actualizado', item);
      return item;
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2025') {
        throw new NotFoundException(`Rol con ID ${id} no encontrado`);
      }
      if (err?.code === 'P2002') {
        throw new ConflictException(
          `Ya existe otro rol con el nombre '${dto.nombre}'.`,
        );
      }
      throw error;
    }
  }

  async remove(id: string) {
    try {
      await this.prisma.rol.delete({
        where: { id: BigInt(id) },
      });
      this.gateway.notificarCambio('roles', 'eliminado', { id });
      return { message: 'Rol eliminado correctamente' };
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2025') {
        throw new NotFoundException(`Rol con ID ${id} no encontrado`);
      }
      if (err?.code === 'P2003') {
        throw new ConflictException(
          'No se puede eliminar: hay usuarios asignados a este rol.',
        );
      }
      throw error;
    }
  }
}
