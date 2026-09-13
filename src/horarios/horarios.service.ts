import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { HorariosGateway } from './horarios.gateway';
import { CreateHorarioDto } from './dto/create-horario.dto';
import { UpdateHorarioDto } from './dto/update-horario.dto';
import { AsignarHorarioDto } from './dto/asignar-horario.dto';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';

dayjs.extend(utc);
dayjs.extend(timezone);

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

  private conDias(id: bigint) {
    return this.prisma.horario.findUniqueOrThrow({
      where: { id },
      include: { horario_dias: { orderBy: { dia_semana: 'asc' } } },
    });
  }

  async create(dto: CreateHorarioDto) {
    const dup = await this.prisma.horario.findUnique({
      where: { nombre: dto.nombre },
    });
    if (dup)
      throw new BadRequestException('Ya existe un horario con ese nombre');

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
          })),
        });
      }
      return h;
    });

    const completo = await this.conDias(creado.id);
    this.gateway.notificarCambio('creado', completo); // 📡 tiempo real
    return completo;
  }

  async findAll(estado?: string) {
    return this.prisma.horario.findMany({
      where: estado ? { estado } : undefined,
      include: { horario_dias: { orderBy: { dia_semana: 'asc' } } },
      orderBy: { id: 'asc' },
    });
  }

  async findById(id: string) {
    try {
      return await this.conDias(BigInt(id));
    } catch {
      throw new NotFoundException('Horario no encontrado');
    }
  }

  async update(id: string, dto: UpdateHorarioDto) {
    await this.findById(id);

    if (dto.nombre) {
      const dup = await this.prisma.horario.findFirst({
        where: { nombre: dto.nombre, NOT: { id: BigInt(id) } },
      });
      if (dup)
        throw new BadRequestException('Ya existe un horario con ese nombre');
    }

    await this.prisma.$transaction(async (tx) => {
      const data: any = { actualizado_en: new Date() };
      if (dto.nombre) data.nombre = dto.nombre;
      if (dto.hora_entrada) data.hora_entrada = this.aTime(dto.hora_entrada);
      if (dto.hora_salida) data.hora_salida = this.aTime(dto.hora_salida);
      if (dto.estado) data.estado = dto.estado;

      await tx.horario.update({ where: { id: BigInt(id) }, data });

      if (dto.dias) {
        await tx.horario_dias.deleteMany({ where: { id_horario: BigInt(id) } });
        await tx.horario_dias.createMany({
          data: dto.dias.map((d) => ({
            id_horario: BigInt(id),
            dia_semana: d.dia_semana,
            es_laborable: d.es_laborable ?? true,
            hora_entrada: d.hora_entrada ? this.aTime(d.hora_entrada) : null,
            hora_salida: d.hora_salida ? this.aTime(d.hora_salida) : null,
          })),
        });
      }
    });

    const completo = await this.conDias(BigInt(id));
    this.gateway.notificarCambio('actualizado', completo); // 📡 tiempo real
    return completo;
  }

  async toggleEstado(id: string) {
    const h = await this.findById(id);
    const estado = h.estado === 'activo' ? 'inactivo' : 'activo';

    await this.prisma.horario.update({
      where: { id: BigInt(id) },
      data: { estado, actualizado_en: new Date() },
    });

    const completo = await this.conDias(BigInt(id));
    this.gateway.notificarCambio('estado', completo); // 📡 tiempo real
    return completo;
  }

  // Asignación: cierra periodo viejo (ayer) y abre nuevo (hoy)
  async asignarHorario(dto: AsignarHorarioDto) {
    const horario = await this.findById(dto.id_horario);
    if (horario.estado !== 'activo') {
      throw new BadRequestException('El horario está inactivo');
    }

    const hoy = dayjs().tz('America/Lima').startOf('day').toDate();
    const fechaInicio = dto.fecha_inicio
      ? dayjs(dto.fecha_inicio).tz('America/Lima').startOf('day').toDate()
      : hoy;

    return this.prisma.$transaction(async (tx) => {
      // cerrar periodo vigente
      const vigente = await tx.empleado_horario.findFirst({
        where: { id_empleado: BigInt(dto.id_empleado), fecha_fin: null },
      });

      if (vigente) {
        await tx.empleado_horario.update({
          where: { id: vigente.id },
          data: {
            fecha_fin: dayjs(fechaInicio).subtract(1, 'day').toDate(),
            actualizado_en: new Date(),
          },
        });
      }

      // abrir periodo nuevo
      const nuevo = await tx.empleado_horario.create({
        data: {
          id_empleado: BigInt(dto.id_empleado),
          id_horario: BigInt(dto.id_horario),
          fecha_inicio: fechaInicio,
        },
      });

      // sincronizar usuario_detalle
      await tx.usuario_detalle.update({
        where: { id_empleado: BigInt(dto.id_empleado) },
        data: {
          id_horario: BigInt(dto.id_horario),
          actualizado_en: new Date(),
        },
      });

      return nuevo;
    });
  }

  // Horario vigente en una fecha. NO filtra por estado (la historia necesita inactivos)
  async getHorarioVigente(idEmpleado: string | bigint, fecha?: Date) {
    const f = dayjs(fecha ?? new Date())
      .tz('America/Lima')
      .startOf('day')
      .toDate();

    const periodo = await this.prisma.empleado_horario.findFirst({
      where: {
        id_empleado: BigInt(idEmpleado),
        fecha_inicio: { lte: f },
        OR: [{ fecha_fin: null }, { fecha_fin: { gte: f } }],
      },
      orderBy: { fecha_inicio: 'desc' },
      include: {
        horario: {
          include: { horario_dias: { orderBy: { dia_semana: 'asc' } } },
        },
      },
    });

    return periodo?.horario ?? null;
  }

  async remove(id: string) {
    const h = await this.findById(id);
    const idBig = BigInt(id);

    await this.prisma.usuario_detalle.updateMany({
      where: { id_horario: idBig },
      data: { id_horario: null },
    });

    await this.prisma.horario_dias.deleteMany({
      where: { id_horario: idBig },
    });

    await this.prisma.empleado_horario.deleteMany({
      where: { id_horario: idBig },
    });

    await this.prisma.horario.delete({
      where: { id: idBig },
    });

    this.gateway.notificarCambio('eliminado' as any, h);
    return { ok: true };
  }
}
