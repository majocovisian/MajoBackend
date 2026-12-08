import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../core/prisma/prisma.service';
import { HorariosGateway } from './horarios.gateway';
import { CreateHorarioDto, HorarioDiaDto } from './dto/create-horario.dto';
import { UpdateHorarioDto } from './dto/update-horario.dto';
import { AsignarHorarioDto } from './dto/asignar-horario.dto';
import { diasVigentes } from './regla-horario';
import { horarioEnFecha, registrarAsignacion } from './horario-empleado';
import {
  FiltrosCambiosHorario,
  listarCambiosHorario,
  registrarCambioHorario,
} from './historial-cambios';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';

dayjs.extend(utc);
dayjs.extend(timezone);

const DIAS_NOMBRE = ['', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

@Injectable()
export class HorariosService {
  constructor(
    private prisma: PrismaService,
    private gateway: HorariosGateway,
  ) {}

  private aTime(hora: string): Date {
    const [h, m] = hora.split(':').map(Number);
    return new Date(Date.UTC(1970, 0, 1, h, m));
  }

  private hoyLimaKey(): string {
    return dayjs().tz('America/Lima').format('YYYY-MM-DD');
  }

  private hoyLima(): Date {
    return new Date(`${this.hoyLimaKey()}T00:00:00Z`);
  }

  private soloVigentes<T extends { horario_dias: any[] }>(
    h: T,
    fecha: string = this.hoyLimaKey(),
  ): T {
    return { ...h, horario_dias: diasVigentes(h.horario_dias, fecha) };
  }

  private async conDias(id: bigint) {
    const h = await this.prisma.horario.findUniqueOrThrow({
      where: { id },
      include: { horario_dias: { orderBy: { dia_semana: 'asc' } } },
    });
    return this.soloVigentes(h);
  }

  private firma(d: {
    es_laborable?: boolean | null;
    hora_entrada?: Date | null;
    hora_salida?: Date | null;
  }): string {
    const hm = (x?: Date | null) => (x ? x.toISOString().slice(11, 16) : '-');
    return `${d.es_laborable === false ? 0 : 1}|${hm(d.hora_entrada)}|${hm(d.hora_salida)}`;
  }

  private validarDias(dias: HorarioDiaDto[] | undefined) {
    const vistos = new Set<number>();
    for (const d of dias ?? []) {
      if (d.dia_semana < 1 || d.dia_semana > 7)
        throw new BadRequestException('Día de la semana inválido');
      if (vistos.has(d.dia_semana))
        throw new BadRequestException('Hay un día repetido en el horario');
      vistos.add(d.dia_semana);
      if ((d.es_laborable ?? true) && (!d.hora_entrada || !d.hora_salida))
        throw new BadRequestException(
          `Completa la hora de entrada y salida del ${DIAS_NOMBRE[d.dia_semana]}`,
        );
    }
  }

  async create(dto: CreateHorarioDto, usuarioId?: bigint) {
    const dup = await this.prisma.horario.findUnique({
      where: { nombre: dto.nombre },
    });
    if (dup)
      throw new BadRequestException('Ya existe un horario con ese nombre');
    this.validarDias(dto.dias);

    const creado = await this.prisma.$transaction(async (tx) => {
      const h = await tx.horario.create({
        data: {
          nombre: dto.nombre,
          hora_entrada: this.aTime(dto.hora_entrada),
          hora_salida: this.aTime(dto.hora_salida),
          estado: 'activo',
        },
      });

      if (dto.dias?.length) {
        await tx.horario_dias.createMany({
          data: dto.dias.map((d) => ({
            id_horario: h.id,
            dia_semana: d.dia_semana,
            es_laborable: d.es_laborable ?? true,
            hora_entrada: d.hora_entrada ? this.aTime(d.hora_entrada) : null,
            hora_salida: d.hora_salida ? this.aTime(d.hora_salida) : null,
            creado_por: usuarioId ?? null,
          })),
        });
      }
      return h;
    });

    const completo = await this.conDias(creado.id);
    this.gateway.notificarCambio('creado', completo);
    return completo;
  }

  async findAll(estado?: string) {
    const horarios = await this.prisma.horario.findMany({
      where: estado ? { estado } : undefined,
      include: { horario_dias: { orderBy: { dia_semana: 'asc' } } },
      orderBy: { id: 'asc' },
    });
    return horarios.map((h) => this.soloVigentes(h));
  }

  async findById(id: string) {
    try {
      return await this.conDias(BigInt(id));
    } catch {
      throw new NotFoundException('Horario no encontrado');
    }
  }

  async update(id: string, dto: UpdateHorarioDto, usuarioId?: bigint) {
    await this.findById(id);
    const idH = BigInt(id);

    if (dto.nombre) {
      const dup = await this.prisma.horario.findFirst({
        where: { nombre: dto.nombre, NOT: { id: idH } },
      });
      if (dup)
        throw new BadRequestException('Ya existe un horario con ese nombre');
    }

    const hoyKey = this.hoyLimaKey();
    const desdeKey = dto.fecha_vigencia ?? hoyKey;
    if (dto.dias) {
      this.validarDias(dto.dias);
      const desdeTest = new Date(`${desdeKey}T00:00:00Z`);
      if (
        Number.isNaN(desdeTest.getTime()) ||
        desdeTest.toISOString().slice(0, 10) !== desdeKey
      )
        throw new BadRequestException('Fecha de vigencia inválida');
      if (desdeKey < hoyKey)
        throw new BadRequestException(
          'No se pueden aplicar cambios con una fecha anterior a hoy. Para corregir un día pasado, edita la asistencia de ese día en Estadísticas.',
        );
    }

    await this.prisma.$transaction(async (tx) => {
      const data: any = { actualizado_en: new Date() };
      if (dto.nombre) data.nombre = dto.nombre;
      if (dto.hora_entrada) data.hora_entrada = this.aTime(dto.hora_entrada);
      if (dto.hora_salida) data.hora_salida = this.aTime(dto.hora_salida);
      if (dto.estado) data.estado = dto.estado;

      await tx.horario.update({ where: { id: idH }, data });

      if (!dto.dias) return;

      const desde = new Date(`${desdeKey}T00:00:00Z`);
      const ayer = new Date(desde.getTime() - 86_400_000);

      const existentes = await tx.horario_dias.findMany({
        where: { id_horario: idH },
      });
      const nuevos = dto.dias.map((d) => ({
        dia_semana: d.dia_semana,
        es_laborable: d.es_laborable ?? true,
        hora_entrada: d.hora_entrada ? this.aTime(d.hora_entrada) : null,
        hora_salida: d.hora_salida ? this.aTime(d.hora_salida) : null,
      }));
      const mapa = (arr: any[]) =>
        new Map(arr.map((x) => [x.dia_semana, this.firma(x)]));
      const a = mapa(diasVigentes(existentes, desdeKey));
      const b = mapa(nuevos);
      const sinCambios =
        a.size === b.size && [...b].every(([k, v]) => a.get(k) === v);
      if (sinCambios) return;

      const futuras = [
        ...new Set(
          existentes
            .map((e) => e.vigente_desde.toISOString().slice(0, 10))
            .filter((k) => k > desdeKey),
        ),
      ].sort();
      if (futuras.length && !dto.confirmar_reemplazo) {
        throw new ConflictException({
          code: 'VERSIONES_FUTURAS',
          message: `Este horario ya tiene cambios programados para ${futuras
            .map((k) => k.split('-').reverse().join('/'))
            .join(
              ', ',
            )}. Si continúas, esos cambios programados se reemplazarán. ¿Continuar?`,
          fechas: futuras,
        });
      }

      await tx.horario_dias.deleteMany({
        where: { id_horario: idH, vigente_desde: { gte: desde } },
      });
      await tx.horario_dias.updateMany({
        where: {
          id_horario: idH,
          vigente_desde: { lt: desde },
          OR: [{ vigente_hasta: null }, { vigente_hasta: { gte: desde } }],
        },
        data: { vigente_hasta: ayer, actualizado_en: new Date() },
      });
      await tx.horario_dias.createMany({
        data: nuevos.map((d) => ({
          id_horario: idH,
          ...d,
          vigente_desde: desde,
          vigente_hasta: null,
          creado_por: usuarioId ?? null,
        })),
      });

      const previos = new Map(
        diasVigentes(existentes, desdeKey).map((d) => [d.dia_semana, d]),
      );
      const siguientes = new Map(nuevos.map((d) => [d.dia_semana, d]));
      for (let n = 1; n <= 7; n++) {
        const x = previos.get(n);
        const y = siguientes.get(n);
        if (!x && !y) continue;
        if (x && y && this.firma(x) === this.firma(y)) continue;
        const labX = !!x && x.es_laborable !== false;
        const labY = !!y && y.es_laborable !== false;
        await registrarCambioHorario(tx, {
          tipo: 'plantilla',
          id_horario: idH,
          fecha_afectada: desde,
          hora_entrada_anterior: labX ? x!.hora_entrada : null,
          hora_salida_anterior: labX ? x!.hora_salida : null,
          hora_entrada_nueva: labY ? y!.hora_entrada : null,
          hora_salida_nueva: labY ? y!.hora_salida : null,
          detalle: `${DIAS_NOMBRE[n]}${!labX && labY ? ': pasa a ser laborable' : labX && !labY ? ': deja de ser laborable' : ''}`,
          modificado_por: usuarioId ?? null,
        });
      }
    });

    const completo = await this.conDias(idH);
    this.gateway.notificarCambio('actualizado', completo);
    return completo;
  }

  async historial(id: string) {
    await this.findById(id);
    const filas = await this.prisma.horario_dias.findMany({
      where: { id_horario: BigInt(id) },
      orderBy: [{ vigente_desde: 'asc' }, { dia_semana: 'asc' }],
    });

    const idsAutor = [
      ...new Set(
        filas.map((f) => f.creado_por).filter((x): x is bigint => x != null),
      ),
    ];
    const autores = idsAutor.length
      ? await this.prisma.usuario_detalle.findMany({
          where: { id_empleado: { in: idsAutor } },
          select: { id_empleado: true, nombres: true, apellidos: true },
        })
      : [];
    const nombreAutor = new Map(
      autores.map((u) => [
        u.id_empleado.toString(),
        `${u.nombres ?? ''} ${u.apellidos ?? ''}`.trim(),
      ]),
    );

    const hoy = this.hoyLimaKey();
    const hm = (x?: Date | null) =>
      x ? x.toISOString().slice(11, 16) : '--:--';
    const key = (d: Date) => d.toISOString().slice(0, 10);

    const grupos = new Map<string, typeof filas>();
    for (const f of filas) {
      const k = key(f.vigente_desde);
      grupos.set(k, [...(grupos.get(k) ?? []), f]);
    }

    const versiones: any[] = [];
    let previa: typeof filas | null = null;
    for (const [desde, dias] of grupos) {
      const hasta = dias.find((d) => d.vigente_hasta)?.vigente_hasta ?? null;
      const cambios: string[] = [];
      if (previa) {
        const ant = new Map(previa.map((d) => [d.dia_semana, d]));
        const act = new Map(dias.map((d) => [d.dia_semana, d]));
        for (let n = 1; n <= 7; n++) {
          const x = ant.get(n);
          const y = act.get(n);
          const labA = !!x && x.es_laborable !== false;
          const labB = !!y && y.es_laborable !== false;
          if (!labA && labB)
            cambios.push(
              `${DIAS_NOMBRE[n]}: se agregó como laborable (${hm(y!.hora_entrada)} - ${hm(y!.hora_salida)})`,
            );
          else if (labA && !labB)
            cambios.push(`${DIAS_NOMBRE[n]}: dejó de ser laborable`);
          else if (labA && labB) {
            if (hm(x!.hora_entrada) !== hm(y!.hora_entrada))
              cambios.push(
                `${DIAS_NOMBRE[n]}: entrada ${hm(x!.hora_entrada)} → ${hm(y!.hora_entrada)}`,
              );
            if (hm(x!.hora_salida) !== hm(y!.hora_salida))
              cambios.push(
                `${DIAS_NOMBRE[n]}: salida ${hm(x!.hora_salida)} → ${hm(y!.hora_salida)}`,
              );
          }
        }
      }
      const hastaKey = hasta ? key(hasta) : null;
      const autor = dias.find((d) => d.creado_por != null)?.creado_por ?? null;
      versiones.push({
        vigente_desde: desde,
        vigente_hasta: hastaKey,
        vigente_ahora: desde <= hoy && (!hastaKey || hastaKey >= hoy),
        programada: desde > hoy,
        registrado_en: dias[0].creado_en,
        editado_por: autor ? (nombreAutor.get(autor.toString()) ?? null) : null,
        cambios,
        dias: dias.map((d) => ({
          dia_semana: d.dia_semana,
          es_laborable: d.es_laborable !== false,
          hora_entrada: hm(d.hora_entrada),
          hora_salida: hm(d.hora_salida),
        })),
      });
      previa = dias;
    }
    return versiones.reverse();
  }

  async toggleEstado(id: string) {
    const h = await this.findById(id);
    const estado = h.estado === 'activo' ? 'inactivo' : 'activo';

    await this.prisma.horario.update({
      where: { id: BigInt(id) },
      data: { estado, actualizado_en: new Date() },
    });

    const completo = await this.conDias(BigInt(id));
    this.gateway.notificarCambio('estado', completo);
    return completo;
  }

  async cambios(filtros: FiltrosCambiosHorario) {
    return listarCambiosHorario(this.prisma, filtros);
  }

  async listarAsignaciones() {
    return this.prisma.usuario_detalle.findMany({
      where: {
        usuario: { estado: 'activo' },
        rol: { nombre: { in: ['Supervisor', 'Empleado', 'Practicante'] } },
      },
      select: {
        id_empleado: true,
        nombres: true,
        apellidos: true,
        url_foto_perfil: true,
        rol: { select: { nombre: true } },
        campana: { select: { nombre: true } },
        horario: { select: { id: true, nombre: true } },
      },
      orderBy: { apellidos: 'asc' },
    });
  }

  async asignarHorario(dto: AsignarHorarioDto, autor?: bigint) {
    const horario = await this.findById(dto.id_horario);
    if (horario.estado !== 'activo') {
      throw new BadRequestException('El horario está inactivo');
    }
    const hoy = this.hoyLima();
    if (
      dto.fecha_inicio &&
      dto.fecha_inicio.slice(0, 10) !== this.hoyLimaKey()
    ) {
      throw new BadRequestException(
        'El horario solo se puede asignar con fecha de hoy.',
      );
    }

    const idEmpleado = BigInt(dto.id_empleado);
    const idHorario = BigInt(dto.id_horario);

    return this.prisma.$transaction(async (tx) => {
      const detalle = await tx.usuario_detalle.findUnique({
        where: { id_empleado: idEmpleado },
        select: { id_empleado: true },
      });
      if (!detalle) throw new NotFoundException('Empleado no encontrado');

      await registrarAsignacion(tx, idEmpleado, idHorario, hoy, autor ?? null);
      await tx.usuario_detalle.update({
        where: { id_empleado: idEmpleado },
        data: { id_horario: idHorario, actualizado_en: new Date() },
      });
      return tx.empleado_horario.findFirst({
        where: { id_empleado: idEmpleado, fecha_fin: null },
        orderBy: { fecha_inicio: 'desc' },
      });
    });
  }

  async getHorarioVigente(idEmpleado: string | bigint, fecha?: Date) {
    const f = dayjs(fecha ?? new Date())
      .tz('America/Lima')
      .format('YYYY-MM-DD');
    const id = BigInt(idEmpleado);

    const [periodos, detalle] = await Promise.all([
      this.prisma.empleado_horario.findMany({
        where: { id_empleado: id },
        include: { horario: { include: { horario_dias: true } } },
        orderBy: [{ fecha_inicio: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.usuario_detalle.findUnique({
        where: { id_empleado: id },
        select: { horario: { include: { horario_dias: true } } },
      }),
    ]);
    const horario = horarioEnFecha(periodos, f, detalle?.horario ?? null);
    return horario ? this.soloVigentes(horario, f) : null;
  }

  async remove(id: string) {
    const h = await this.findById(id);
    const idBig = BigInt(id);

    const usos = await this.prisma.horario_registro.count({
      where: { id_horario: idBig },
    });
    if (usos > 0) {
      throw new BadRequestException(
        `No se puede eliminar: ${usos} registro(s) de asistencia usan este horario. Desactívalo en su lugar.`,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.usuario_detalle.updateMany({
        where: { id_horario: idBig },
        data: { id_horario: null },
      });
      await tx.horario_dias.deleteMany({ where: { id_horario: idBig } });
      await tx.empleado_horario.deleteMany({ where: { id_horario: idBig } });
      await tx.horario.delete({ where: { id: idBig } });
    });

    this.gateway.notificarCambio('eliminado' as any, h);
    return { ok: true };
  }
}
