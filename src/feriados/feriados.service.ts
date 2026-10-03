import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { FeriadosGateway } from './feriados.gateway';
import { CreateFeriadoDto } from './dto/create-feriado.dto';
import { UpdateFeriadoDto } from './dto/update-feriado.dto';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';

dayjs.extend(utc);
dayjs.extend(timezone);

@Injectable()
export class FeriadosService {
  constructor(
    private prisma: PrismaService,
    private gateway: FeriadosGateway,
  ) {}

  private aTime(hora: string): Date {
    const [h, m] = hora.split(':').map(Number);
    return new Date(Date.UTC(1970, 0, 1, h, m));
  }

  private aDate(fecha: string): Date {
    return dayjs(fecha).tz('America/Lima').startOf('day').toDate();
  }

  private limiteRetroceso(): Date {
    return dayjs().tz('America/Lima').subtract(1, 'month').startOf('day').toDate();
  }

  private validarNoPasado(fecha: Date, accion: string) {
    if (fecha < this.limiteRetroceso()) {
      throw new BadRequestException(
        `No se puede ${accion} feriados con más de 1 mes de antigüedad`,
      );
    }
  }

  private condRango(f: Date) {
    return {
      fecha: { lte: f },
      OR: [{ fecha_fin: null, fecha: { gte: f } }, { fecha_fin: { gte: f } }],
    };
  }

  private validarBase(dto: { aplica_todos?: boolean; id_empleado?: string }) {
    if (dto.aplica_todos === false && !dto.id_empleado) {
      throw new BadRequestException(
        'Si no aplica a todos, debes indicar el empleado',
      );
    }
    if (dto.aplica_todos !== false && dto.id_empleado) {
      throw new BadRequestException('Si aplica a todos, no envíes id_empleado');
    }
  }

  private async validarSolape(
    inicio: Date,
    fin: Date,
    global: boolean,
    idEmpleado: bigint | null,
    excluirId?: bigint,
  ) {
    const solape = await this.prisma.feriado.findFirst({
      where: {
        aplica_todos: global,
        id_empleado: global ? null : idEmpleado,
        fecha: { lte: fin },
        OR: [
          { fecha_fin: null, fecha: { gte: inicio } },
          { fecha_fin: { gte: inicio } },
        ],
        ...(excluirId ? { NOT: { id: excluirId } } : {}),
      },
    });

    if (solape) {
      const ini = dayjs(solape.fecha).format('YYYY-MM-DD');
      const finS = solape.fecha_fin
        ? ' → ' + dayjs(solape.fecha_fin).format('YYYY-MM-DD')
        : '';
      throw new BadRequestException(
        `El periodo se solapa con "${solape.nombre}" (${ini}${finS})`,
      );
    }
  }

  private conEmpleado(id: bigint) {
    return this.prisma.feriado.findUniqueOrThrow({
      where: { id },
      include: {
        usuario: {
          select: {
            usuario_detalle: { select: { nombres: true, apellidos: true } },
          },
        },
      },
    });
  }

  async create(dto: CreateFeriadoDto) {
    const tipo = dto.tipo ?? 'feriado';
    const global = dto.aplica_todos ?? true;
    const ids = global
      ? []
      : dto.id_empleados?.length
        ? dto.id_empleados
        : dto.id_empleado
          ? [dto.id_empleado]
          : [];

    if (!global && ids.length === 0) {
      throw new BadRequestException('Selecciona al menos un empleado');
    }

    const inicio = this.aDate(dto.fecha);
    const fin = dto.fecha_fin ? this.aDate(dto.fecha_fin) : inicio;
    if (fin < inicio)
      throw new BadRequestException('fecha_fin no puede ser anterior a fecha');
    this.validarNoPasado(inicio, 'registrar');

    const esMedioDia =
      tipo === 'jornada_parcial' ? true : (dto.es_medio_dia ?? false);
    const horaLimite =
      dto.hora_limite ?? (tipo === 'jornada_parcial' ? '13:00' : undefined);
    if (esMedioDia && !horaLimite)
      throw new BadRequestException('El medio día requiere una hora_limite');
    if (esMedioDia && fin > inicio)
      throw new BadRequestException(
        'El medio día solo aplica a feriados de un día',
      );

    if (global) await this.validarSolape(inicio, fin, true, null);
    else
      for (const id of ids)
        await this.validarSolape(inicio, fin, false, BigInt(id));

    const data = {
      fecha: inicio,
      fecha_fin: dto.fecha_fin ? fin : null,
      nombre: dto.nombre,
      descripcion: dto.descripcion ?? null,
      tipo,
      es_laborable: false,
      es_medio_dia: esMedioDia,
      hora_limite: horaLimite ? this.aTime(horaLimite) : null,
      requiere_autorizacion: dto.requiere_autorizacion ?? false,
      horas_extras_aplica: dto.horas_extras_aplica ?? true,
      horas_extras_tipo:
        dto.horas_extras_tipo ?? (tipo === 'feriado' ? 'triple' : 'simple'),
    };

    try {
      let descAnuncio = dto.descripcion ?? '';
      const fStr = dayjs(inicio).format('DD/MM/YYYY');
      if (tipo === 'jornada_parcial' && horaLimite) {
        descAnuncio = `Jornada parcial el ${fStr} con salida programada a las ${horaLimite}. ${descAnuncio}`.trim();
      } else if (tipo === 'feriado') {
        descAnuncio = `Día Feriado el ${fStr}. ${descAnuncio}`.trim();
      }
      await this.prisma.anuncio.create({
        data: {
          titulo: `📅 ${dto.nombre}`,
          subtitulo: tipo === 'jornada_parcial' ? `Jornada Parcial (${horaLimite})` : 'Día Feriado / Especial',
          descripcion: descAnuncio,
          fecha_publicacion: new Date(),
          fecha_vencimiento: fin,
          activo: true,
        },
      });
    } catch (e) {
      console.error('[FeriadosService] No se pudo generar anuncio automático:', e);
    }

    if (global) {
      const creado = await this.prisma.feriado.create({
        data: { ...data, aplica_todos: true, id_empleado: null },
      });
      const completo = await this.conEmpleado(creado.id);
      this.gateway.notificarCambio('creado', completo);
      return completo;
    }

    const creados = await this.prisma.$transaction(
      ids.map((id) =>
        this.prisma.feriado.create({
          data: { ...data, aplica_todos: false, id_empleado: BigInt(id) },
        }),
      ),
    );

    for (const c of creados) {
      const completo = await this.conEmpleado(c.id);
      this.gateway.notificarCambio('creado', completo);
    }
    return creados;
  }

  async findAll(desde?: string, hasta?: string) {
    let where: any = {};

    if (desde && hasta) {
      const d = this.aDate(desde);
      const h = this.aDate(hasta);
      where = {
        fecha: { lte: h },
        OR: [{ fecha_fin: null, fecha: { gte: d } }, { fecha_fin: { gte: d } }],
      };
    } else if (desde) {
      const d = this.aDate(desde);
      where = {
        OR: [{ fecha_fin: null, fecha: { gte: d } }, { fecha_fin: { gte: d } }],
      };
    } else if (hasta) {
      where = { fecha: { lte: this.aDate(hasta) } };
    }

    return this.prisma.feriado.findMany({
      where,
      orderBy: { fecha: 'asc' },
      include: {
        usuario: {
          select: {
            usuario_detalle: { select: { nombres: true, apellidos: true } },
          },
        },
      },
    });
  }

  async findById(id: string) {
    try {
      return await this.conEmpleado(BigInt(id));
    } catch {
      throw new NotFoundException('Feriado no encontrado');
    }
  }

  async getFeriadoDe(fecha: string, idEmpleado?: string) {
    const f = this.aDate(fecha);

    if (idEmpleado) {
      const especifico = await this.prisma.feriado.findFirst({
        where: {
          ...this.condRango(f),
          aplica_todos: false,
          id_empleado: BigInt(idEmpleado),
        },
      });
      if (especifico) return especifico;
    }

    return this.prisma.feriado.findFirst({
      where: { ...this.condRango(f), aplica_todos: true },
    });
  }

  async update(id: string, dto: UpdateFeriadoDto) {
    const actual = await this.findById(id);
    this.validarNoPasado(actual.fecha as Date, 'modificar');

    const inicio = dto.fecha ? this.aDate(dto.fecha) : (actual.fecha as Date);
    let fin: Date;
    if (dto.fecha_fin !== undefined)
      fin = dto.fecha_fin ? this.aDate(dto.fecha_fin) : inicio;
    else fin = actual.fecha_fin ? (actual.fecha_fin as Date) : inicio;
    if (fin < inicio)
      throw new BadRequestException('fecha_fin no puede ser anterior a fecha');
    this.validarNoPasado(inicio, 'modificar');

    const medioDia = dto.es_medio_dia ?? actual.es_medio_dia ?? false;
    const tieneLimite =
      dto.hora_limite !== undefined ? !!dto.hora_limite : !!actual.hora_limite;
    if (medioDia && !tieneLimite) {
      throw new BadRequestException('El medio día requiere una hora_limite');
    }
    if (medioDia && fin > inicio) {
      throw new BadRequestException(
        'El medio día solo aplica a feriados de un día',
      );
    }

    const global = dto.aplica_todos ?? actual.aplica_todos ?? true;
    const idEmp = dto.id_empleado
      ? BigInt(dto.id_empleado)
      : actual.id_empleado;
    if (!global && !idEmp) {
      throw new BadRequestException(
        'Si no aplica a todos, debes indicar el empleado',
      );
    }
    if (global && dto.id_empleado) {
      throw new BadRequestException('Si aplica a todos, no envíes id_empleado');
    }

    await this.validarSolape(inicio, fin, global, idEmp, BigInt(id));

    const data: any = { actualizado_en: new Date() };
    if (dto.fecha) data.fecha = inicio;
    if (dto.fecha_fin !== undefined)
      data.fecha_fin = dto.fecha_fin ? fin : null;
    if (dto.nombre) data.nombre = dto.nombre;
    if (dto.descripcion !== undefined) data.descripcion = dto.descripcion;
    if (dto.tipo) data.tipo = dto.tipo;
    if (dto.aplica_todos !== undefined) {
      data.aplica_todos = dto.aplica_todos;
      if (dto.aplica_todos) data.id_empleado = null;
    }
    if (dto.id_empleado) data.id_empleado = BigInt(dto.id_empleado);
    if (dto.es_medio_dia !== undefined) data.es_medio_dia = dto.es_medio_dia;
    if (dto.hora_limite) data.hora_limite = this.aTime(dto.hora_limite);
    if (dto.requiere_autorizacion !== undefined) {
      data.requiere_autorizacion = dto.requiere_autorizacion;
    }
    if (dto.horas_extras_aplica !== undefined)
      data.horas_extras_aplica = dto.horas_extras_aplica;
    if (dto.horas_extras_tipo) data.horas_extras_tipo = dto.horas_extras_tipo;

    try {
      await this.prisma.feriado.update({ where: { id: BigInt(id) }, data });
    } catch (e: any) {
      if (e?.code === 'P2002') {
        throw new BadRequestException(
          'Ya existe un feriado que inicia en esa fecha',
        );
      }
      throw e;
    }

    const completo = await this.conEmpleado(BigInt(id));
    this.gateway.notificarCambio('actualizado', completo);
    return completo;
  }

  async remove(id: string) {
    const feriado = await this.findById(id);
    this.validarNoPasado(feriado.fecha as Date, 'eliminar');
    await this.prisma.feriado.delete({ where: { id: BigInt(id) } });
    this.gateway.notificarCambio('eliminado', feriado);
    return { ok: true };
  }

  async listarEmpleados() {
    const rolAdmin = await this.prisma.rol.findFirst({
      where: { nombre: { contains: 'admin', mode: 'insensitive' } },
    });

    const rows = await this.prisma.usuario_detalle.findMany({
      where: {
        usuario: { estado: 'activo' },
        ...(rolAdmin ? { id_rol: { not: rolAdmin.id } } : {}),
      },
      select: {
        id_empleado: true,
        nombres: true,
        apellidos: true,
        rol: { select: { nombre: true } },
        usuario: {
          select: { usuario_practicante: { select: { id_empleado: true } } },
        },
      },
      orderBy: { nombres: 'asc' },
    });

    return rows.map((r) => ({
      id_empleado: r.id_empleado,
      nombres: r.nombres,
      apellidos: r.apellidos,
      rol: r.rol?.nombre ?? '',
      grupo: r.usuario.usuario_practicante ? 'practicante' : 'empleado',
    }));
  }

  private whereGrupo(base: any) {
    return {
      nombre: base.nombre,
      fecha: base.fecha,
      tipo: base.tipo,
      aplica_todos: base.aplica_todos,
      fecha_fin: base.fecha_fin ?? null,
    };
  }

  async removeGrupo(id: string) {
    const base = await this.findById(id);
    this.validarNoPasado(base.fecha as Date, 'eliminar');
    const rows = await this.prisma.feriado.findMany({
      where: this.whereGrupo(base),
    });
    await this.prisma.feriado.deleteMany({
      where: { id: { in: rows.map((r) => r.id) } },
    });
    for (const r of rows) this.gateway.notificarCambio('eliminado', r);
    return { ok: true };
  }

  async updateGrupo(id: string, dto: CreateFeriadoDto) {
    const base = await this.findById(id);
    this.validarNoPasado(base.fecha as Date, 'modificar');
    this.validarNoPasado(this.aDate(dto.fecha), 'registrar');
    const rows = await this.prisma.feriado.findMany({
      where: this.whereGrupo(base),
    });
    await this.prisma.feriado.deleteMany({
      where: { id: { in: rows.map((r) => r.id) } },
    });
    for (const r of rows) this.gateway.notificarCambio('eliminado', r);
    return this.create(dto);
  }
}
