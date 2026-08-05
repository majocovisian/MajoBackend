import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class BancoService {
  constructor(private prisma: PrismaService) {}

  async findAll() {
    const items = await this.prisma.banco.findMany({
      orderBy: { nombre: 'asc' },
    });
    return items.map((i) => ({
      id: i.id.toString(),
      nombre: i.nombre,
      codigo: i.codigo || undefined,
    }));
  }

  async create(dto: { nombre: string; codigo?: string }) {
    try {
      const nuevo = await this.prisma.banco.create({ data: dto });
      return {
        id: nuevo.id.toString(),
        nombre: nuevo.nombre,
        codigo: nuevo.codigo || undefined,
      };
    } catch (error: any) {
      if (error.code === 'P2002')
        throw new ConflictException(`El banco '${dto.nombre}' ya existe.`);
      throw error;
    }
  }

  async update(id: string, dto: { nombre: string; codigo?: string }) {
    try {
      const actualizado = await this.prisma.banco.update({
        where: { id: BigInt(id) },
        data: dto,
      });
      return {
        id: actualizado.id.toString(),
        nombre: actualizado.nombre,
        codigo: actualizado.codigo || undefined,
      };
    } catch (error: any) {
      if (error.code === 'P2025')
        throw new NotFoundException('Banco no encontrado');
      if (error.code === 'P2002')
        throw new ConflictException(`Ya existe otro banco con ese nombre.`);
      throw error;
    }
  }

  async remove(id: string) {
    try {
      await this.prisma.banco.delete({ where: { id: BigInt(id) } });
      return { message: 'Eliminado correctamente' };
    } catch (error: any) {
      if (error.code === 'P2025') throw new NotFoundException('No encontrado');
      if (error.code === 'P2003')
        throw new ConflictException(
          'No se puede eliminar: hay cuentas bancarias registradas.',
        );
      throw error;
    }
  }
}
