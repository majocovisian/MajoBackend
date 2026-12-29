import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../core/prisma/prisma.service';
import { VentasGateway } from './ventas.gateway';

type Fila = {
  id: bigint;
  nombre: string;
  color: string;
  orden: number;
  activo: boolean;
  clave?: string | null;
  _count?: Record<string, number>;
};

type Delegado = {
  findMany(args: unknown): Promise<Fila[]>;
  findFirst(args: unknown): Promise<Fila | null>;
  findUnique(args: unknown): Promise<Fila | null>;
  create(args: unknown): Promise<Fila>;
  update(args: unknown): Promise<Fila>;
  delete(args: unknown): Promise<Fila>;
  count(args?: unknown): Promise<number>;
  aggregate(args: unknown): Promise<{ _max: { orden: number | null } }>;
};

export abstract class CatalogoColorService {
  protected constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: VentasGateway,
    private readonly modelo: 'base_estado' | 'venta_seguimiento',
    private readonly relacion: 'base_registro' | 'formularios',
  ) {}

  private get delegado() {
    return this.prisma[this.modelo] as unknown as Delegado;
  }

  private aItem({ id, nombre, color, orden, clave }: Fila) {
    return { id: Number(id), nombre, color, orden, clave: clave ?? null };
  }

  private avisar() {
    this.gateway.avisarCatalogos();
  }

  async activos() {
    const filas = await this.delegado.findMany({
      where: { activo: true },
      orderBy: [{ orden: 'asc' }, { id: 'asc' }],
    });
    return filas.map((f) => this.aItem(f));
  }

  async catalogo() {
    const filas = await this.delegado.findMany({
      orderBy: [{ orden: 'asc' }, { id: 'asc' }],
      include: { _count: { select: { [this.relacion]: true } } },
    });
    return filas.map((f) => ({
      ...this.aItem(f),
      activo: f.activo,
      registros: f._count?.[this.relacion] ?? 0,
    }));
  }

  private async buscar(id: number) {
    const fila = await this.delegado.findUnique({
      where: { id: BigInt(id) },
      include: { _count: { select: { [this.relacion]: true } } },
    });
    if (!fila) throw new NotFoundException('Estado no encontrado');
    return fila;
  }

  private async nombreLibre(nombre: string, excluirId?: bigint) {
    const limpio = nombre.replace(/\s+/g, ' ').trim().toUpperCase();
    const existente = await this.delegado.findFirst({
      where: {
        nombre: { equals: limpio, mode: 'insensitive' },
        ...(excluirId ? { id: { not: excluirId } } : {}),
      },
    });
    if (existente) {
      throw new BadRequestException(`Ya existe un estado llamado "${limpio}"`);
    }
    return limpio;
  }

  async crear(nombre: string, color: string) {
    const limpio = await this.nombreLibre(nombre);
    const { _max } = await this.delegado.aggregate({ _max: { orden: true } });
    const creado = await this.delegado.create({
      data: {
        nombre: limpio,
        color: color.toUpperCase(),
        orden: (_max.orden ?? 0) + 1,
      },
    });
    this.avisar();
    return this.aItem(creado);
  }

  async actualizar(
    id: number,
    {
      nombre,
      color,
      activo,
    }: { nombre?: string; color?: string; activo?: boolean },
  ) {
    const fila = await this.buscar(id);
    const actualizado = await this.delegado.update({
      where: { id: fila.id },
      data: {
        ...(nombre !== undefined
          ? { nombre: await this.nombreLibre(nombre, fila.id) }
          : {}),
        ...(color !== undefined ? { color: color.toUpperCase() } : {}),
        ...(activo !== undefined ? { activo } : {}),
        actualizado_en: new Date(),
      },
    });
    this.avisar();
    return this.aItem(actualizado);
  }

  async ordenar(ids: number[]) {
    const unicos = [...new Set(ids)];
    const total = await this.delegado.count();
    if (unicos.length !== ids.length || unicos.length !== total) {
      throw new BadRequestException(
        'El orden debe incluir todos los estados una vez',
      );
    }
    await this.prisma.$transaction(
      unicos.map(
        (id, i) =>
          this.delegado.update({
            where: { id: BigInt(id) },
            data: { orden: i + 1 },
          }) as never,
      ),
    );
    this.avisar();
    return { ordenados: unicos.length };
  }

  async eliminar(id: number) {
    const fila = await this.buscar(id);
    if (fila.clave) {
      throw new BadRequestException(
        'Este estado lo usa el sistema y no se puede eliminar',
      );
    }
    const usos = fila._count?.[this.relacion] ?? 0;
    if (usos > 0) {
      throw new BadRequestException(
        `Hay ${usos} registros con este estado. Desactívalo en lugar de eliminarlo.`,
      );
    }
    await this.delegado.delete({ where: { id: fila.id } });
    this.avisar();
    return { eliminado: true };
  }
}

@Injectable()
export class EstadosService extends CatalogoColorService {
  constructor(prisma: PrismaService, gateway: VentasGateway) {
    super(prisma, gateway, 'base_estado', 'base_registro');
  }
}

@Injectable()
export class SeguimientosService extends CatalogoColorService {
  constructor(prisma: PrismaService, gateway: VentasGateway) {
    super(prisma, gateway, 'venta_seguimiento', 'formularios');
  }
}
