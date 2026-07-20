// src/catalogos/roles/roles.service.ts
import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/client';

@Injectable()
export class RolesService {
  constructor(private prisma: PrismaService) {}

  async findAll() {
    const roles = await this.prisma.rol.findMany({
      select: { id: true, nombre: true, descripcion: true },
      orderBy: { nombre: 'asc' },
    });

    return roles.map((r) => ({
      id: r.id.toString(),
      nombre: r.nombre,
      descripcion: r.descripcion || undefined,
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

      return {
        id: nuevo.id.toString(),
        nombre: nuevo.nombre,
        descripcion: nuevo.descripcion || undefined,
      };
    } catch (error) {
      if (
        error instanceof PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(`El rol '${dto.nombre}' ya existe.`);
      }
      throw error;
    }
  }

  async update(id: string, dto: { nombre: string; descripcion?: string }) {
    try {
      const actualizado = await this.prisma.rol.update({
        where: { id: BigInt(id) },
        data: {
          nombre: dto.nombre,
          descripcion: dto.descripcion || null,
        },
      });

      return {
        id: actualizado.id.toString(),
        nombre: actualizado.nombre,
        descripcion: actualizado.descripcion || undefined,
      };
    } catch (error) {
      if (error instanceof PrismaClientKnownRequestError) {
        if (error.code === 'P2025') {
          throw new NotFoundException(`Rol con ID ${id} no encontrado`);
        }
        if (error.code === 'P2002') {
          throw new ConflictException(
            `Ya existe otro rol con el nombre '${dto.nombre}'.`,
          );
        }
      }
      throw error;
    }
  }

  async remove(id: string) {
    try {
      await this.prisma.rol.delete({
        where: { id: BigInt(id) },
      });
      return { message: 'Rol eliminado correctamente' };
    } catch (error) {
      if (error instanceof PrismaClientKnownRequestError) {
        if (error.code === 'P2025') {
          throw new NotFoundException(`Rol con ID ${id} no encontrado`);
        }
        if (error.code === 'P2003') {
          throw new ConflictException(
            'No se puede eliminar: hay usuarios asignados a este rol.',
          );
        }
      }
      throw error;
    }
  }
}
