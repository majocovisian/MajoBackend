// src/recibos/services/recibos.service.ts
import { Injectable, ConflictException } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { DeclararReciboDto } from 'src/recibos/dto/declarar-recibo.dto';

@Injectable()
export class RecibosService {
  constructor(private readonly prisma: PrismaService) {}

  // Lista todos los recibos del empleado autenticado ordenados por fecha
  async listarMisRecibos(idEmpleado: bigint) {
    return this.prisma.recibos_honorarios.findMany({
      where: { id_empleado: idEmpleado },
      orderBy: { fecha_declaracion: 'desc' },
    });
  }

  // Declara un nuevo recibo validando unicidad del número
  async declararRecibo(idEmpleado: bigint, dto: DeclararReciboDto) {
    try {
      return await this.prisma.recibos_honorarios.create({
        data: {
          id_empleado: idEmpleado,
          mes_facturacion: dto.mes_facturacion,
          numero_recibo: dto.numero_recibo,
          monto_total: dto.monto_total,
        },
      });
    } catch (error: any) {
      // Manejo seguro de error de unicidad (P2002) sin importar versión de Prisma
      if (error?.code === 'P2002') {
        throw new ConflictException(
          `El número de recibo "${dto.numero_recibo}" ya existe en el sistema`,
        );
      }
      throw error;
    }
  }

  // Elimina un recibo solo si pertenece al empleado actual
  async eliminarRecibo(idEmpleado: bigint, reciboId: bigint) {
    return this.prisma.recibos_honorarios.delete({
      where: { id: reciboId, id_empleado: idEmpleado },
    });
  }
}
