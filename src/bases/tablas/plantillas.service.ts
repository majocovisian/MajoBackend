import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { nombreUsuario } from '../nombre-usuario';
import { VentasGateway } from '../ventas.gateway';
import { DATOS_PERSONA, persona, puedeUsarTabla } from './accesos.service';
import type {
  ActualizarPlantillaDto,
  ColumnaDto,
  CrearPlantillaDto,
  CrearTablaDto,
} from './tablas.dto';

const limpiar = (valor: string) => valor.replace(/\s+/g, ' ').trim();

@Injectable()
export class PlantillasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: VentasGateway,
  ) {}

  async listar() {
    const plantillas = await this.prisma.venta_plantilla.findMany({
      where: { activo: true },
      orderBy: [{ orden: 'asc' }, { id: 'asc' }],
      include: { _count: { select: { tablas: { where: { activo: true } } } } },
    });
    const protegidas = await this.protegidas();
    return plantillas.map((p) => ({
      protegida: protegidas.has(p.id),
      id: Number(p.id),
      nombre: p.nombre,
      color: p.color,
      tipo: p.tipo,
      columnas: p.columnas,
      id_campana: p.id_campana === null ? null : Number(p.id_campana),
      tablas: p._count.tablas,
    }));
  }

  private async protegidas() {
    const originales = await this.prisma.venta_plantilla.groupBy({
      by: ['tipo'],
      where: { tipo: { not: 'personalizada' } },
      _min: { id: true },
    });
    return new Set(originales.map((o) => o._min.id));
  }
  private async activa(id: number) {
    const plantilla = await this.prisma.venta_plantilla.findFirst({
      where: { id: BigInt(id), activo: true },
    });
    if (!plantilla) throw new NotFoundException('Plantilla no encontrada');
    return plantilla;
  }

  private nombreOcupado(nombre: string, excluirId?: number) {
    return this.prisma.venta_plantilla.findFirst({
      where: {
        activo: true,
        nombre: { equals: nombre, mode: 'insensitive' },
        ...(excluirId ? { id: { not: BigInt(excluirId) } } : {}),
      },
      select: { id: true },
    });
  }

  private async nombreLibre(nombre: string, excluirId?: number) {
    const limpio = limpiar(nombre);
    if (await this.nombreOcupado(limpio, excluirId)) {
      throw new BadRequestException(
        `Ya existe una plantilla llamada "${limpio}"`,
      );
    }
    return limpio;
  }

  private columnasValidas(columnas: ColumnaDto[]) {
    const limpias = columnas.map(({ id, nombre, tipo, catalogo }) => ({
      id,
      nombre: limpiar(nombre),
      tipo,
      ...(tipo === 'seleccion' ? { catalogo } : {}),
    }));
    const unicos = (valores: string[]) => new Set(valores).size;
    if (
      unicos(limpias.map((c) => c.id)) !== limpias.length ||
      unicos(limpias.map((c) => c.nombre.toLowerCase())) !== limpias.length
    ) {
      throw new BadRequestException('Hay columnas con el mismo nombre');
    }
    return limpias as unknown as Prisma.InputJsonValue;
  }

  private async campanaValida(id: number | null) {
    if (id === null) return null;
    const campana = await this.prisma.campana.findFirst({
      where: { id: BigInt(id), activo: true },
      select: { id: true },
    });
    if (!campana) throw new BadRequestException('Campaña no válida');
    return campana.id;
  }

  private async insertar(datos: Prisma.venta_plantillaUncheckedCreateInput) {
    const { _max } = await this.prisma.venta_plantilla.aggregate({
      _max: { orden: true },
    });
    const { id } = await this.prisma.venta_plantilla.create({
      data: { ...datos, orden: (_max.orden ?? 0) + 1 },
    });
    this.gateway.avisarTablas();
    return { id: Number(id) };
  }

  async crear(dto: CrearPlantillaDto) {
    return this.insertar({
      columnas: this.columnasValidas(dto.columnas),
      nombre: await this.nombreLibre(dto.nombre),
      color: dto.color.toUpperCase(),
      id_campana: await this.campanaValida(dto.id_campana ?? null),
    });
  }

  async duplicar(id: number) {
    const origen = await this.activa(id);
    if (origen.tipo === 'vodafone') {
      throw new BadRequestException(
        'Vodafone funciona con la Base de clientes y no se puede duplicar',
      );
    }
    let nombre = '';
    for (let n = 1; !nombre; n++) {
      const sufijo = n === 1 ? ' (copia)' : ` (copia ${n})`;
      const candidato = origen.nombre.slice(0, 60 - sufijo.length) + sufijo;
      if (!(await this.nombreOcupado(candidato))) nombre = candidato;
    }
    return this.insertar({
      nombre,
      color: origen.color,
      tipo: origen.tipo,
      id_campana: origen.id_campana,
      columnas: origen.columnas as Prisma.InputJsonValue,
    });
  }

  async actualizar(id: number, dto: ActualizarPlantillaDto) {
    const plantilla = await this.activa(id);
    if (dto.columnas && plantilla.tipo !== 'personalizada') {
      throw new BadRequestException(
        `Las columnas de ${plantilla.nombre} son fijas; solo puedes cambiar su nombre y color`,
      );
    }
    await this.prisma.venta_plantilla.update({
      where: { id: plantilla.id },
      data: {
        ...(dto.nombre !== undefined
          ? { nombre: await this.nombreLibre(dto.nombre, id) }
          : {}),
        ...(dto.color !== undefined ? { color: dto.color.toUpperCase() } : {}),
        ...(dto.id_campana !== undefined &&
        dto.id_campana !==
          (plantilla.id_campana === null ? null : Number(plantilla.id_campana))
          ? { id_campana: await this.campanaValida(dto.id_campana) }
          : {}),
        ...(dto.columnas
          ? { columnas: this.columnasValidas(dto.columnas) }
          : {}),
        actualizado_en: new Date(),
      },
    });
    this.gateway.avisarTablas();
    return { id };
  }

  async eliminar(id: number) {
    const plantilla = await this.activa(id);
    if ((await this.protegidas()).has(plantilla.id)) {
      throw new BadRequestException(
        `La plantilla ${plantilla.nombre} no se puede eliminar`,
      );
    }
    await this.prisma.venta_plantilla.update({
      where: { id: plantilla.id },
      data: { activo: false, actualizado_en: new Date() },
    });
    this.gateway.avisarTablas();
    return { id, eliminado: true };
  }

  async listarTablas(id: number) {
    const plantilla = await this.activa(id);
    const tablas = await this.prisma.venta_tabla.findMany({
      where: { id_plantilla: plantilla.id, activo: true },
      orderBy: { nombre: 'asc' },
      include: {
        responsable: { select: DATOS_PERSONA },
        permisos: {
          where: { nivel: { not: 'ninguno' } },
          select: { id_usuario: true },
        },
      },
    });
    return tablas.map((t) => ({
      id: Number(t.id),
      nombre: t.nombre,
      responsable: t.responsable && {
        id: Number(t.responsable.id),
        nombre: nombreUsuario(t.responsable),
      },
      compartida: new Set(
        t.permisos
          .filter((p) => p.id_usuario !== t.id_responsable)
          .map((p) => p.id_usuario),
      ).size,
    }));
  }

  async candidatos(id: number) {
    const plantilla = await this.activa(id);
    const usuarios = await this.prisma.usuario.findMany({
      where: {
        estado: 'activo',
        usuario_detalle: { rol: { nombre: { not: 'Admin' } } },
        ...(plantilla.tipo === 'vodafone'
          ? {
              venta_tablas: {
                none: { id_plantilla: plantilla.id, activo: true },
              },
            }
          : {}),
      },
      select: DATOS_PERSONA,
    });
    return usuarios
      .filter(
        (u) =>
          plantilla.tipo !== 'vodafone' ||
          (persona(u).rol === 'Empleado' &&
            puedeUsarTabla(plantilla.tipo, persona(u))),
      )
      .map((u) => ({
        id: Number(u.id),
        nombre: nombreUsuario(u),
        cargo: persona(u).cargo,
      }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }

  async crearTabla(id: number, dto: CrearTablaDto) {
    const plantilla = await this.activa(id);
    const nombre = limpiar(dto.nombre);
    const repetida = await this.prisma.venta_tabla.findFirst({
      where: {
        id_plantilla: plantilla.id,
        activo: true,
        nombre: { equals: nombre, mode: 'insensitive' },
      },
      select: { id: true },
    });
    if (repetida) {
      throw new BadRequestException(`Ya existe una tabla llamada "${nombre}"`);
    }
    const permitidos = await this.candidatos(id);
    if (!permitidos.some((p) => p.id === dto.id_responsable)) {
      throw new BadRequestException(
        'Esa persona no puede recibir una tabla de esta plantilla',
      );
    }
    const tabla = await this.prisma.venta_tabla.create({
      data: {
        nombre,
        id_plantilla: plantilla.id,
        id_responsable: BigInt(dto.id_responsable),
      },
    });
    this.gateway.avisarTablas();
    return { id: Number(tabla.id) };
  }

  async quitarTabla(idTabla: number) {
    const { count } = await this.prisma.venta_tabla.updateMany({
      where: { id: BigInt(idTabla), activo: true },
      data: { activo: false, actualizado_en: new Date() },
    });
    if (count === 0) throw new NotFoundException('Tabla no encontrada');
    this.gateway.avisarTablas();
    return { id: idTabla, eliminado: true };
  }
}
