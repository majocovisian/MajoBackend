import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CatalogosGateway } from '../../common/catalogos-gateway/catalogos.gateway';

@Injectable()
export class BancoService {
  constructor(
    private prisma: PrismaService,
    private gateway: CatalogosGateway,
  ) {}

  async findAll() {
    const items = await this.prisma.banco.findMany({
      orderBy: { nombre: 'asc' },
    });
    return items.map((i) => ({
      id: i.id.toString(),
      nombre: i.nombre,
      codigo: i.codigo || undefined,
      activo: i.activo,
    }));
  }

  async create(dto: { nombre: string; codigo?: string }) {
    try {
      const nuevo = await this.prisma.banco.create({
        data: {
          nombre: dto.nombre,
          codigo: dto.codigo || null,
        },
      });
      const item = {
        id: nuevo.id.toString(),
        nombre: nuevo.nombre,
        codigo: nuevo.codigo || undefined,
        activo: nuevo.activo,
      };
      this.gateway.notificarCambio('banco', 'creado', item);
      return item;
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2002') {
        throw new ConflictException(`El banco '${dto.nombre}' ya existe.`);
      }
      throw error;
    }
  }

  async update(
    id: string,
    dto: { nombre?: string; codigo?: string; activo?: boolean },
  ) {
    try {
      const data: {
        nombre?: string;
        codigo?: string | null;
        activo?: boolean;
      } = {};
      if (dto.nombre !== undefined) data.nombre = dto.nombre;
      if (dto.codigo !== undefined) data.codigo = dto.codigo || null;
      if (dto.activo !== undefined) data.activo = dto.activo;
      const actualizado = await this.prisma.banco.update({
        where: { id: BigInt(id) },
        data,
      });
      const item = {
        id: actualizado.id.toString(),
        nombre: actualizado.nombre,
        codigo: actualizado.codigo || undefined,
        activo: actualizado.activo,
      };
      this.gateway.notificarCambio('banco', 'actualizado', item);
      return item;
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2025') {
        throw new NotFoundException(`Banco con ID ${id} no encontrado`);
      }
      if (err?.code === 'P2002') {
        throw new ConflictException(
          `Ya existe otro banco con el nombre '${dto.nombre}'.`,
        );
      }
      throw error;
    }
  }

  async remove(id: string) {
    try {
      await this.prisma.banco.delete({
        where: { id: BigInt(id) },
      });
      this.gateway.notificarCambio('banco', 'eliminado', { id });
      return { message: 'Banco eliminado correctamente' };
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2025') {
        throw new NotFoundException(`Banco con ID ${id} no encontrado`);
      }
      if (err?.code === 'P2003') {
        throw new ConflictException(
          'No se puede eliminar: hay cuentas bancarias registradas.',
        );
      }
      throw error;
    }
  }
}
