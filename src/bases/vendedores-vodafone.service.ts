import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../core/prisma/prisma.service';
import { nombreUsuario } from './nombre-usuario';
import { DATOS_PERSONA, persona } from './tablas/accesos.service';
import { VentasGateway } from './ventas.gateway';

const CANDIDATOS = {
  estado: 'activo',
  usuario_detalle: { rol: { nombre: 'Empleado' } },
};

@Injectable()
export class VendedoresVodafoneService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: VentasGateway,
  ) {}

  async listar() {
    const usuarios = await this.prisma.usuario.findMany({
      where: CANDIDATOS,
      select: {
        ...DATOS_PERSONA,
        es_vendedor_vodafone: true,
        vendedor_vodafone_seguimientos: true,
      },
    });
    return usuarios
      .map((u) => ({
        id: Number(u.id),
        nombre: nombreUsuario(u),
        cargo: persona(u).cargo,
        vendedor: u.es_vendedor_vodafone,
        seguimientos: u.vendedor_vodafone_seguimientos,
      }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }

  async ids() {
    const usuarios = await this.prisma.usuario.findMany({
      where: { ...CANDIDATOS, es_vendedor_vodafone: true },
      select: { id: true },
    });
    return usuarios.map((u) => Number(u.id));
  }

  async cambiar(id: number, activo: boolean, seguimientos: number[] = []) {
    const { count } = await this.prisma.usuario.updateMany({
      where: { id: BigInt(id), ...(activo ? CANDIDATOS : {}) },
      data: {
        es_vendedor_vodafone: activo,
        vendedor_vodafone_seguimientos: activo
          ? [...new Set(seguimientos)]
          : [],
      },
    });
    if (count === 0) throw new NotFoundException('Empleado no encontrado');
    this.gateway.avisarTablas();
    this.gateway.avisarCambio();
    return { id, vendedor: activo };
  }
}
