// src/asistencia/services/asistencia.service.ts
import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import {
  MarcarAsistenciaDto,
  AccionAsistencia,
} from 'src/asistencia/dto/marcar-asistencia.dto';
import type { JwtPayload } from 'src/auth/interfaces/jwt-payload.interface';
import { FiltroAsistenciaDto } from 'src/asistencia/dto/filtro-asistencia.dto';

@Injectable()
export class AsistenciaService {
  constructor(private readonly prisma: PrismaService) {}

  async marcar(user: JwtPayload, dto: MarcarAsistenciaDto) {
    const hoy = new Date();
    const fechaDate = new Date(
      hoy.getFullYear(),
      hoy.getMonth(),
      hoy.getDate(),
    );

    let registro = await this.prisma.horario_registro.findFirst({
      where: { id_empleado: BigInt(user.id_empleado), fecha: fechaDate },
    });

    if (!registro && dto.accion !== AccionAsistencia.ENTRADA) {
      throw new BadRequestException('Debe marcar entrada antes de esta acción');
    }

    if (!registro && dto.accion === AccionAsistencia.ENTRADA) {
      registro = await this.prisma.horario_registro.create({
        data: {
          id_empleado: BigInt(user.id_empleado),
          entrada: hoy,
          fecha: fechaDate,
        },
      });
    } else if (registro) {
      const updateData: any = {};
      switch (dto.accion) {
        case AccionAsistencia.BREAK_START:
          updateData.inicio_break = hoy;
          break;
        case AccionAsistencia.BREAK_FIN:
          updateData.fin_break = hoy;
          break;
        case AccionAsistencia.ALMUERZO_START:
          updateData.inicio_almuerzo = hoy;
          break;
        case AccionAsistencia.ALMUERZO_FIN:
          updateData.fin_almuerzo = hoy;
          break;
        case AccionAsistencia.BANO_START:
          updateData.inicio_bano = hoy;
          break;
        case AccionAsistencia.BANO_FIN:
          updateData.fin_bano = hoy;
          break;
        case AccionAsistencia.SALIDA:
          updateData.salida = hoy;
          break;
        default:
          throw new BadRequestException(`Acción no soportada: ${dto.accion}`);
      }
      registro = await this.prisma.horario_registro.update({
        where: { id: registro.id },
        data: updateData,
      });
    }

    // Pasamos registro.id para evitar consultas extra en recalcularReporteDiario
    await this.recalcularReporteDiario(
      BigInt(user.id_empleado),
      fechaDate,
      registro!.id,
    );
    return registro;
  }

  async obtenerRegistroHoy(idEmpleado: bigint) {
    const hoy = new Date();
    const fechaDate = new Date(
      hoy.getFullYear(),
      hoy.getMonth(),
      hoy.getDate(),
    );
    return this.prisma.horario_registro.findFirst({
      where: { id_empleado: idEmpleado, fecha: fechaDate },
    });
  }

  async obtenerMetricas(idEmpleado: bigint, filtro: FiltroAsistenciaDto) {
    const mes = filtro.mes ?? new Date().getMonth() + 1;
    const anio = filtro.anio ?? new Date().getFullYear();
    const inicio = new Date(anio, mes - 1, 1);
    const fin = new Date(anio, mes, 0, 23, 59, 59);

    const reportes = await this.prisma.reporte_diario_empleado.findMany({
      where: { id_empleado: idEmpleado, fecha: { gte: inicio, lte: fin } },
    });

    // Sumatorias simples desde tabla pre-calculada
    return {
      totalTardanza: reportes.reduce(
        (sum, r) => sum + (r.tardanza_minutos || 0),
        0,
      ),
      totalHorasExtras: reportes.reduce(
        (sum, r) => sum + (r.horas_extras_minutos || 0),
        0,
      ),
      totalHorasLaborales: reportes.reduce(
        (sum, r) => sum + (r.horas_laborales_minutos || 0),
        0,
      ),
      diasTrabajados: reportes.length,
    };
  }

  async obtenerCalendario(idEmpleado: bigint, filtro: FiltroAsistenciaDto) {
    const mes = filtro.mes ?? new Date().getMonth() + 1;
    const anio = filtro.anio ?? new Date().getFullYear();
    const inicio = new Date(anio, mes - 1, 1);
    const fin = new Date(anio, mes, 0, 23, 59, 59);

    return this.prisma.reporte_diario_empleado.findMany({
      where: { id_empleado: idEmpleado, fecha: { gte: inicio, lte: fin } },
      select: {
        fecha: true,
        horas_laborales_minutos: true,
        tardanza_minutos: true,
        horas_extras_minutos: true,
      },
    });
  }

  async obtenerDetalle(idEmpleado: bigint, registroId: bigint) {
    return this.prisma.horario_registro.findUniqueOrThrow({
      where: { id: registroId, id_empleado: idEmpleado },
    });
  }

  async sincronizarBano(idEmpleado: bigint, banoTurnoId: bigint) {
    const hoy = new Date();
    const fechaDate = new Date(
      hoy.getFullYear(),
      hoy.getMonth(),
      hoy.getDate(),
    );

    const turno = await this.prisma.bano_turno.findUniqueOrThrow({
      where: { id: banoTurnoId, id_empleado: idEmpleado },
    });

    // Buscar si ya existe registro del día
    const existente = await this.prisma.horario_registro.findFirst({
      where: { id_empleado: idEmpleado, fecha: fechaDate },
    });

    if (existente) {
      // Si existe, no hacemos nada o actualizamos algún campo si fuera necesario
      return {
        success: true,
        message: 'Registro del día ya existe',
        registroId: existente.id,
      };
    } else {
      // Si no existe, creamos uno básico vinculado al baño
      const nuevo = await this.prisma.horario_registro.create({
        data: {
          id_empleado: idEmpleado,
          fecha: fechaDate,
          entrada: turno.hora_inicio,
        },
      });
      return {
        success: true,
        message: 'Baño sincronizado y registro creado',
        registroId: nuevo.id,
      };
    }
  }

  private async recalcularReporteDiario(
    idEmpleado: bigint,
    fecha: Date,
    registroId: bigint,
  ) {
    const [registro, usuarioDetalle, configs] = await Promise.all([
      this.prisma.horario_registro.findUniqueOrThrow({
        where: { id: registroId },
      }),
      this.prisma.usuario_detalle.findUniqueOrThrow({
        where: { id_empleado: idEmpleado },
        include: { horario: { include: { horario_dias: true } } },
      }),
      this.prisma.configuracion.findMany({
        where: {
          clave: {
            in: [
              'tolerancia_tardanza_minutos',
              'break_limite_minutos',
              'almuerzo_limite_minutos',
            ],
          },
        },
      }),
    ]);

    const diaSemana = fecha.getDay() === 0 ? 7 : fecha.getDay();
    const configDia = usuarioDetalle.horario?.horario_dias.find(
      (d) => d.dia_semana === diaSemana,
    );

    if (!configDia || !configDia.es_laborable) {
      await this.prisma.reporte_diario_empleado.upsert({
        where: { id_empleado_fecha: { id_empleado: idEmpleado, fecha } },
        create: {
          id_empleado: idEmpleado,
          fecha,
          horas_laborales_minutos: 0,
          tardanza_minutos: 0,
          horas_extras_minutos: 0,
        },
        update: {
          horas_laborales_minutos: 0,
          tardanza_minutos: 0,
          horas_extras_minutos: 0,
        },
      });
      return;
    }

    const getVal = (clave: string, def: number) =>
      Number(configs.find((c) => c.clave === clave)?.valor || def);
    const toleranciaMin = getVal('tolerancia_tardanza_minutos', 10);

    let minutosTrabajados = 0;
    if (registro.entrada && registro.salida) {
      minutosTrabajados = Math.floor(
        (registro.salida.getTime() - registro.entrada.getTime()) / 60000,
      );
      if (registro.inicio_break && registro.fin_break)
        minutosTrabajados -= Math.floor(
          (registro.fin_break.getTime() - registro.inicio_break.getTime()) /
            60000,
        );
      if (registro.inicio_almuerzo && registro.fin_almuerzo)
        minutosTrabajados -= Math.floor(
          (registro.fin_almuerzo.getTime() -
            registro.inicio_almuerzo.getTime()) /
            60000,
        );
    }

    let tardanzaMin = 0;
    if (registro.entrada && configDia.hora_entrada) {
      const horaProg = new Date(fecha);
      horaProg.setHours(
        configDia.hora_entrada.getHours(),
        configDia.hora_entrada.getMinutes(),
        0,
        0,
      );
      const diff = Math.floor(
        (registro.entrada.getTime() - horaProg.getTime()) / 60000,
      );
      if (diff > toleranciaMin) tardanzaMin = diff - toleranciaMin;
    }

    let horasExtrasMin = 0;
    if (registro.salida && configDia.hora_salida) {
      const horaProg = new Date(fecha);
      horaProg.setHours(
        configDia.hora_salida.getHours(),
        configDia.hora_salida.getMinutes(),
        0,
        0,
      );
      const diff = Math.floor(
        (registro.salida.getTime() - horaProg.getTime()) / 60000,
      );
      if (diff > 0) horasExtrasMin = diff;
    }

    await this.prisma.reporte_diario_empleado.upsert({
      where: { id_empleado_fecha: { id_empleado: idEmpleado, fecha } },
      create: {
        id_empleado: idEmpleado,
        fecha,
        horas_laborales_minutos: minutosTrabajados,
        tardanza_minutos: tardanzaMin,
        horas_extras_minutos: horasExtrasMin,
        exceso_break: 0,
        exceso_almuerzo: 0,
      },
      update: {
        horas_laborales_minutos: minutosTrabajados,
        tardanza_minutos: tardanzaMin,
        horas_extras_minutos: horasExtrasMin,
      },
    });
  }
}
