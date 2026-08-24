import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CatalogosGateway } from '../../common/catalogos-gateway/catalogos.gateway';

@Injectable()
export class DocIdentidadService {
  constructor(
    private prisma: PrismaService,
    private gateway: CatalogosGateway,
  ) {}

  async findAll() {
    const items = await this.prisma.doc_identidad.findMany({
      orderBy: { nombre: 'asc' },
    });
    return items.map((i) => ({
      id: i.id.toString(),
      nombre: i.nombre,
      cantidad_caracteres: i.cantidad_caracteres || undefined,
      activo: i.activo,
    }));
  }

  async create(dto: { nombre: string; cantidad_caracteres?: number }) {
    try {
      const nuevo = await this.prisma.doc_identidad.create({
        data: {
          nombre: dto.nombre,
          cantidad_caracteres: dto.cantidad_caracteres ?? null,
        },
      });
      const item = {
        id: nuevo.id.toString(),
        nombre: nuevo.nombre,
        cantidad_caracteres: nuevo.cantidad_caracteres || undefined,
        activo: nuevo.activo,
      };
      this.gateway.notificarCambio('doc-identidad', 'creado', item);
      return item;
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2002') {
        throw new ConflictException(`El documento '${dto.nombre}' ya existe.`);
      }
      throw error;
    }
  }

  async update(
    id: string,
    dto: { nombre?: string; cantidad_caracteres?: number; activo?: boolean },
  ) {
    try {
      const data: {
        nombre?: string;
        cantidad_caracteres?: number | null;
        activo?: boolean;
      } = {};
      if (dto.nombre !== undefined) data.nombre = dto.nombre;
      if (dto.cantidad_caracteres !== undefined)
        data.cantidad_caracteres = dto.cantidad_caracteres ?? null;
      if (dto.activo !== undefined) data.activo = dto.activo;
      const actualizado = await this.prisma.doc_identidad.update({
        where: { id: BigInt(id) },
        data,
      });
      const item = {
        id: actualizado.id.toString(),
        nombre: actualizado.nombre,
        cantidad_caracteres: actualizado.cantidad_caracteres || undefined,
        activo: actualizado.activo,
      };
      this.gateway.notificarCambio('doc-identidad', 'actualizado', item);
      return item;
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2025') {
        throw new NotFoundException(
          `Documento de identidad con ID ${id} no encontrado`,
        );
      }
      if (err?.code === 'P2002') {
        throw new ConflictException(
          `Ya existe otro documento con el nombre '${dto.nombre}'.`,
        );
      }
      throw error;
    }
  }

  async remove(id: string) {
    try {
      await this.prisma.doc_identidad.delete({
        where: { id: BigInt(id) },
      });
      this.gateway.notificarCambio('doc-identidad', 'eliminado', { id });
      return { message: 'Documento de identidad eliminado correctamente' };
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2025') {
        throw new NotFoundException(
          `Documento de identidad con ID ${id} no encontrado`,
        );
      }
      if (err?.code === 'P2003') {
        throw new ConflictException(
          'No se puede eliminar: hay identidades registradas.',
        );
      }
      throw error;
    }
  }
}
