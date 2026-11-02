import { ConflictException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CatalogosGateway } from '../catalogos-gateway/catalogos.gateway';

export type CatalogoDto = { nombre?: string; activo?: boolean } & Record<
  string,
  unknown
>;

type CatalogoRow = { id: bigint; nombre: string; activo: boolean } & Record<
  string,
  unknown
>;

interface CatalogoDelegate {
  findMany(args: unknown): Promise<CatalogoRow[]>;
  create(args: unknown): Promise<CatalogoRow>;
  update(args: unknown): Promise<CatalogoRow>;
  delete(args: unknown): Promise<unknown>;
}

export interface CatalogoCampoExtra {
  nombre: string;
  vacio: 'falsy' | 'nullish';
}

export interface CatalogoConfig {
  modelo: string;
  evento: string;
  camposExtra?: CatalogoCampoExtra[];
  activoEnCreate?: boolean;
  mensajes: {
    yaExiste: (nombre: string | undefined) => string;
    yaExisteOtro: (nombre: string | undefined) => string;
    noEncontrado: (id: string) => string;
    eliminado: string;
    enUso: string;
  };
}

export abstract class CatalogoBaseService {
  protected constructor(
    protected readonly prisma: PrismaService,
    protected readonly gateway: CatalogosGateway,
    private readonly config: CatalogoConfig,
  ) {}

  private get delegate(): CatalogoDelegate {
    return (this.prisma as unknown as Record<string, CatalogoDelegate>)[
      this.config.modelo
    ];
  }

  private toItem(row: CatalogoRow) {
    const item: Record<string, unknown> = {
      id: row.id.toString(),
      nombre: row.nombre,
    };
    for (const campo of this.config.camposExtra ?? []) {
      item[campo.nombre] = row[campo.nombre] || undefined;
    }
    item.activo = row.activo;
    return item;
  }

  private valorVacio(campo: CatalogoCampoExtra, valor: unknown) {
    return campo.vacio === 'falsy' ? valor || null : (valor ?? null);
  }

  async findAll() {
    const items = await this.delegate.findMany({ orderBy: { nombre: 'asc' } });
    return items.map((i) => this.toItem(i));
  }

  async create(dto: CatalogoDto) {
    try {
      const data: Record<string, unknown> = { nombre: dto.nombre };
      for (const campo of this.config.camposExtra ?? []) {
        data[campo.nombre] = this.valorVacio(campo, dto[campo.nombre]);
      }
      if (this.config.activoEnCreate) data.activo = dto.activo ?? true;
      const nuevo = await this.delegate.create({ data });
      const item = this.toItem(nuevo);
      this.gateway.notificarCambio(this.config.evento, 'creado', item);
      return item;
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2002') {
        throw new ConflictException(this.config.mensajes.yaExiste(dto.nombre));
      }
      throw error;
    }
  }

  async update(id: string, dto: CatalogoDto) {
    try {
      const data: Record<string, unknown> = {};
      if (dto.nombre !== undefined) data.nombre = dto.nombre;
      for (const campo of this.config.camposExtra ?? []) {
        if (dto[campo.nombre] !== undefined) {
          data[campo.nombre] = this.valorVacio(campo, dto[campo.nombre]);
        }
      }
      if (dto.activo !== undefined) data.activo = dto.activo;
      const actualizado = await this.delegate.update({
        where: { id: BigInt(id) },
        data,
      });
      const item = this.toItem(actualizado);
      this.gateway.notificarCambio(this.config.evento, 'actualizado', item);
      return item;
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2025') {
        throw new NotFoundException(this.config.mensajes.noEncontrado(id));
      }
      if (err?.code === 'P2002') {
        throw new ConflictException(
          this.config.mensajes.yaExisteOtro(dto.nombre),
        );
      }
      throw error;
    }
  }

  async remove(id: string) {
    try {
      await this.delegate.delete({ where: { id: BigInt(id) } });
      this.gateway.notificarCambio(this.config.evento, 'eliminado', { id });
      return { message: this.config.mensajes.eliminado };
    } catch (error: unknown) {
      const err = error as { code?: string };
      if (err?.code === 'P2025') {
        throw new NotFoundException(this.config.mensajes.noEncontrado(id));
      }
      if (err?.code === 'P2003') {
        throw new ConflictException(this.config.mensajes.enUso);
      }
      throw error;
    }
  }
}
