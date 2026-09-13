import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TipoMarca } from './dto/registrar-tiempo.dto';
import { Cron, CronExpression } from "@nestjs/schedule";

@Injectable()
export class AsistenciaService {
  constructor(private readonly prisma: PrismaService) { }

  private configCache: { data: Record<string, number>; exp: number } | null = null;

  async getConfig(): Promise<Record<string, number>> {
    const now = Date.now();
    if (this.configCache && this.configCache.exp > now) return this.configCache.data;
    const rows = await this.prisma.configuracion.findMany();
    const data: Record<string, number> = {};
    for (const r of rows) {
      const v = Number(r.valor);
      if (!Number.isNaN(v)) data[r.clave] = v;
    }
    this.configCache = { data, exp: now + 60_000 };
    return data;
  }

  invalidarConfigCache() {
    this.configCache = null;
  }

  private soloFecha(date: Date): Date {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  }

  private diaSemanaDe(fecha: Date): number {
    const d = fecha.getUTCDay();
    return d === 0 ? 7 : d;
  }

  private minutosEntre(a: Date, b: Date): number {
    return Math.floor((b.getTime() - a.getTime()) / 60000);
  }

  private ahoraPeru(): Date {
    const ahora = new Date();
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Lima',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    const parts = formatter.formatToParts(ahora);
    const get = (type: string) => parts.find((p) => p.type === type)?.value || '0';
    return new Date(
      Date.UTC(
        parseInt(get('year')),
        parseInt(get('month')) - 1,
        parseInt(get('day')),
        parseInt(get('hour')),
        parseInt(get('minute')),
        parseInt(get('second')),
      ),
    );
  }

  private combinar(fecha: Date, hora: Date): Date {
    return new Date(
      Date.UTC(
        fecha.getUTCFullYear(),
        fecha.getUTCMonth(),
        fecha.getUTCDate(),
        hora.getUTCHours(),
        hora.getUTCMinutes(),
        0,
        0,
      ),
    );
  }

  async obtenerRegistroHoy(idEmpleado: bigint) {
    const hoy = this.soloFecha(this.ahoraPeru());
    return this.prisma.horario_registro.findFirst({
      where: { id_empleado: idEmpleado, fecha: hoy },
    });
  }

  async registrarTiempo(idEmpleado: bigint, tipo: TipoMarca) {
    const ahora = this.ahoraPeru();
    const hoy = this.soloFecha(ahora);
    let registro = await this.prisma.horario_registro.findFirst({
      where: { id_empleado: idEmpleado, fecha: hoy },
    });

    // ✅✅ CASO NUEVO: El SÍ guarda el instante exacto (las extras cuentan desde aquí)
    if (tipo === 'decision_extras' as any) {
      if (!registro) {
        throw new BadRequestException('Debe marcar entrada primero');
      }
      await this.prisma.horario_registro.update({
        where: { id: registro.id },
        data: { acepto_extras: true, inicio_extras: ahora },
      });
      await this.recalcularReporteDiario(idEmpleado, hoy);
      return { ok: true };
    }

    // ✅✅ CASO NUEVO: Salida automática (10 min sin respuesta) A LA HORA PROGRAMADA
    if (tipo === 'salida_auto' as any) {
      if (!registro || registro.salida) return { ok: false };
      const prog = await this.getSalidaProgramada(idEmpleado, hoy);
      await this.prisma.horario_registro.update({
        where: { id: registro.id },
        data: { salida: prog ?? ahora, salida_automatica: true },
      });
      await this.recalcularReporteDiario(idEmpleado, hoy);
      return { ok: true };
    }

    const dataUpdate: any = {};

    switch (tipo) {
      case TipoMarca.ENTRADA: {
        if (registro?.entrada) {
          throw new BadRequestException('Ya marcó entrada hoy');
        }
        const horarioSnap = await this.getHorarioVigente(idEmpleado, hoy);
        const configVentana = await this.getConfig();
        const ventana = configVentana['ventana_entrada_minutos'] ?? 5;
        const diaHoy = horarioSnap?.horario_dias?.find(
          (d: any) => d.dia_semana === this.diaSemanaDe(hoy),
        );
        if (diaHoy?.es_laborable && diaHoy.hora_entrada) {
          const entradaEsperada = this.combinar(hoy, diaHoy.hora_entrada);
          const desde = new Date(entradaEsperada.getTime() - ventana * 60_000);
          if (ahora.getTime() < desde.getTime()) {
            const p2 = (n: number) => String(n).padStart(2, '0');
            throw new BadRequestException(
              `Aún no puedes marcar entrada (ingreso ${p2(entradaEsperada.getUTCHours())}:${p2(entradaEsperada.getUTCMinutes())}). Habilitado desde ${p2(desde.getUTCHours())}:${p2(desde.getUTCMinutes())}.`,
            );
          }
        }
        dataUpdate.entrada = ahora;
        dataUpdate.fecha = hoy;
        dataUpdate.id_horario = horarioSnap?.id ?? null;
        break;
      }
      case TipoMarca.INICIO_BREAK:
        if (!registro) throw new BadRequestException('Debe marcar entrada primero');
        if (registro.inicio_break) throw new BadRequestException('Break ya usado hoy (uno por día)');
        dataUpdate.inicio_break = ahora;
        break;
      case TipoMarca.FIN_BREAK:
        if (!registro?.inicio_break) throw new BadRequestException('No hay break activo');
        if (registro.fin_break) throw new BadRequestException('Break ya finalizado');
        dataUpdate.fin_break = ahora;
        break;
      case TipoMarca.INICIO_ALMUERZO:
        if (!registro) throw new BadRequestException('Debe marcar entrada primero');
        if (registro.inicio_almuerzo) throw new BadRequestException('Almuerzo ya usado hoy (uno por día)');
        dataUpdate.inicio_almuerzo = ahora;
        break;
      case TipoMarca.FIN_ALMUERZO:
        if (!registro?.inicio_almuerzo) throw new BadRequestException('No hay almuerzo activo');
        if (registro.fin_almuerzo) throw new BadRequestException('Almuerzo ya finalizado');
        dataUpdate.fin_almuerzo = ahora;
        break;
      case TipoMarca.SALIDA:
        if (!registro) throw new BadRequestException('Debe marcar entrada primero');
        if (registro.salida) throw new BadRequestException('Ya marcó salida hoy');
        dataUpdate.salida = ahora;
        dataUpdate.salida_automatica = false;
        break;
    }

    if (!registro) {
      registro = await this.prisma.horario_registro.create({
        data: { id_empleado: idEmpleado, ...dataUpdate },
      });
    } else {
      registro = await this.prisma.horario_registro.update({
        where: { id: registro.id },
        data: dataUpdate,
      });
    }
    await this.recalcularReporteDiario(idEmpleado, hoy);
    return registro;
  }

  private async calcularTardanza(
    idEmpleado: bigint,
    fecha: Date,
  ): Promise<{ minutos: number; estado: string }> {
    const config = await this.getConfig();
    const tolerancia = config['tolerancia_tardanza_minutos'] ?? 0;
    const fechaSolo = this.soloFecha(fecha);
    const registro = await this.prisma.horario_registro.findFirst({
      where: { id_empleado: idEmpleado, fecha: fechaSolo },
    });
    if (!registro?.entrada) return { minutos: 0, estado: 'sin_entrada' };
    const regla = await this.resolverReglaDia(idEmpleado, registro, fechaSolo);
    if (!regla?.hora_entrada) return { minutos: 0, estado: 'no_laborable' };
    const entradaEsperada = this.combinar(fechaSolo, regla.hora_entrada);
    const diffMin = this.minutosEntre(entradaEsperada, new Date(registro.entrada));
    if (diffMin <= tolerancia) return { minutos: 0, estado: 'puntual' };
    return { minutos: Math.max(1, diffMin), estado: 'tardanza' };
  }

  private calcularDuraciones(registro: any) {
    let durBreak = 0;
    let durAlmuerzo = 0;
    if (registro?.inicio_break && registro?.fin_break) {
      durBreak = this.minutosEntre(new Date(registro.inicio_break), new Date(registro.fin_break));
    }
    if (registro?.inicio_almuerzo && registro?.fin_almuerzo) {
      durAlmuerzo = this.minutosEntre(new Date(registro.inicio_almuerzo), new Date(registro.fin_almuerzo));
    }
    return { durBreak, durAlmuerzo };
  }

  private calcularHorasLaborales(registro: any): number {
    if (!registro?.entrada || !registro?.salida) return 0;
    const total = this.minutosEntre(new Date(registro.entrada), new Date(registro.salida));
    const { durBreak, durAlmuerzo } = this.calcularDuraciones(registro);
    return Math.max(0, total - durBreak - durAlmuerzo);
  }

  private calcularMinutosEsperados(fecha: Date, regla: any, feriado: any): number {
    if (!regla?.es_laborable || !regla.hora_entrada || !regla.hora_salida) return 0;
    const ent = this.combinar(fecha, regla.hora_entrada);
    let sal = this.combinar(fecha, regla.hora_salida);
    if (feriado?.es_medio_dia && feriado.hora_limite) sal = this.combinar(fecha, feriado.hora_limite);
    return Math.max(0, this.minutosEntre(ent, sal));
  }

  private calcularHorasExtras(idEmpleado: bigint, registro: any, fecha: Date, feriado: any): number {
    // ⚠️ Este método se usa en otros lugares (estadísticas). Lo dejamos como antes.
    // El cálculo OFICIAL de extras del día está en recalcularReporteDiario.
    if (!registro?.entrada || !registro?.salida) return 0;
    const regla = this.resolverReglaDiaSync(idEmpleado, registro, fecha);
    if (!regla?.hora_salida) return 0;
    if (feriado?.horas_extras_aplica) return this.calcularHorasLaborales(registro);
    let salidaOficial = this.combinar(this.soloFecha(fecha), regla.hora_salida);
    if (feriado?.es_medio_dia && feriado.hora_limite)
      salidaOficial = this.combinar(this.soloFecha(fecha), feriado.hora_limite);
    return Math.max(0, this.minutosEntre(salidaOficial, new Date(registro.salida)));
  }

  async procesarSalidaAutomatica() {
    const config = await this.getConfig();
    const horasOffset = config['salida_automatica_offset_horas'] ?? 11;
    const ahora = this.ahoraPeru();
    const registrosSinSalida = await this.prisma.horario_registro.findMany({
      where: { salida: null, entrada: { not: null } },
      include: {
        usuario: {
          include: {
            empleado_horario: {
              where: { fecha_fin: null },
              include: { horario: { include: { horario_dias: true } } },
            },
          },
        },
      },
    });
    const resultados: any[] = [];
    for (const reg of registrosSinSalida) {
      let horario: any = null;
      if (reg.id_horario) {
        horario = await this.prisma.horario.findUnique({
          where: { id: reg.id_horario },
          include: { horario_dias: true },
        });
      }
      if (!horario) horario = reg.usuario.empleado_horario[0]?.horario;
      if (!horario || !reg.fecha) continue;
      const diaSemana = this.diaSemanaDe(reg.fecha);
      const horarioDia = horario.horario_dias.find((d: any) => d.dia_semana === diaSemana);
      if (!horarioDia?.hora_salida) continue;
      const salidaHorario = this.combinar(this.soloFecha(reg.fecha), horarioDia.hora_salida);
      const horasTranscurridas = Math.floor((ahora.getTime() - salidaHorario.getTime()) / 3_600_000);
      if (horasTranscurridas >= horasOffset) {
        const actualizado = await this.prisma.horario_registro.update({
          where: { id: reg.id },
          data: { salida: salidaHorario, salida_automatica: true },
        });
        await this.recalcularReporteDiario(reg.id_empleado, reg.fecha);
        resultados.push(actualizado);
      }
    }
    return resultados;
  }

  // ✅✅ NUEVO CRON: cada 10 minutos, red de seguridad para salidas automáticas
  @Cron(CronExpression.EVERY_10_MINUTES)
  async procesarSalidasAutomaticasCron() {
    const hoy = this.soloFecha(this.ahoraPeru());
    const ahora = this.ahoraPeru();
    const abiertos = await this.prisma.horario_registro.findMany({
      where: { fecha: hoy, salida: null },
    });
    for (const reg of abiertos) {
      const salidaProg = await this.getSalidaProgramada(reg.id_empleado, hoy);
      if (!salidaProg) continue;

      if (
        !reg.acepto_extras &&
        ahora.getTime() >= salidaProg.getTime() + 10 * 60000
      ) {
        // ✅ 10 min sin respuesta → salida A LA HORA PROGRAMADA (no cuentan esos 10 min)
        await this.prisma.horario_registro.update({
          where: { id: reg.id },
          data: { salida: salidaProg, salida_automatica: true },
        });
        await this.recalcularReporteDiario(reg.id_empleado, hoy);
      } else if (
        reg.acepto_extras &&
        ahora.getTime() >= Date.UTC(
          hoy.getUTCFullYear(),
          hoy.getUTCMonth(),
          hoy.getUTCDate(),
          23, 50,
        )
      ) {
        // ✅ Con extras → corte final del día 23:50
        await this.prisma.horario_registro.update({
          where: { id: reg.id },
          data: { salida: ahora, salida_automatica: true },
        });
        await this.recalcularReporteDiario(reg.id_empleado, hoy);
      }
    }
  }

  async obtenerEstadoCalendarioSemanal(idEmpleado: bigint, fechaInicioSemana: Date) {
    const inicioBase = this.soloFecha(fechaInicioSemana);
    const inicio = new Date(inicioBase.getTime() - inicioBase.getUTCDay() * 86_400_000);
    const dias: any[] = [];
    for (let i = 0; i < 7; i++) {
      const fecha = new Date(inicio.getTime() + i * 86_400_000);
      const dia = await this.calcularDiaCalendario(idEmpleado, fecha);
      dias.push(dia);
    }
    this.marcarSemanaCompleta(dias);
    return dias;
  }

  private marcarSemanaCompleta(dias: any[]) {
    const diasLaborales = dias.filter(
      (d) =>
        d.estado !== 'no_laborable' &&
        d.estado !== 'feriado' &&
        d.estado !== 'jornada_parcial',
    );
    const todosAsistieron =
      diasLaborales.length > 0 &&
      diasLaborales.every((d) =>
        ['puntual', 'tardanza', 'justificado', 'justificado_pendiente'].includes(d.estado),
      );
    if (todosAsistieron) {
      dias.forEach((d) => {
        if (d.estado === 'no_laborable') {
          d.estado = 'semana_completa';
          d.color = 'verde';
        }
      });
    }
  }

  private async calcularDiaCalendario(idEmpleado: bigint, fecha: Date) {
    const fechaSolo = this.soloFecha(fecha);
    const diaSemana = this.diaSemanaDe(fechaSolo);
    const feriado = await this.obtenerFeriadoDelDia(fechaSolo, idEmpleado);
    if (feriado) {
      return {
        fecha: fechaSolo,
        diaSemana,
        estado:
          feriado.tipo === 'feriado'
            ? 'feriado'
            : feriado.tipo === 'jornada_parcial'
              ? 'jornada_parcial'
              : 'no_laborable',
        color:
          feriado.tipo === 'feriado'
            ? 'rojo'
            : feriado.tipo === 'jornada_parcial'
              ? 'celeste'
              : 'naranja',
        motivo: feriado.nombre,
        entrada: null,
        salida: null,
      };
    }
    const esLaborable = await this.esDiaLaborable(idEmpleado, fecha);
    if (!esLaborable) {
      return {
        fecha: fechaSolo,
        diaSemana,
        estado: 'no_laborable',
        color: 'gris',
        entrada: null,
        salida: null,
      };
    }
    const just = await this.obtenerJustificacionDelDia(idEmpleado, fechaSolo);
    if (just) {
      let estado: string;
      if (just.estado === 'rechazado') estado = 'falta';
      else if (just.estado === 'pendiente') estado = 'justificado_pendiente';
      else estado = 'justificado';
      const color =
        estado === 'falta'
          ? 'rojo'
          : estado === 'justificado_pendiente'
            ? 'azul_claro'
            : 'morado';
      return { fecha: fechaSolo, diaSemana, estado, color, entrada: null, salida: null };
    }
    const registro = await this.prisma.horario_registro.findFirst({
      where: { id_empleado: idEmpleado, fecha: fechaSolo },
    });
    if (!registro?.entrada) {
      return {
        fecha: fechaSolo,
        diaSemana,
        estado: 'falta',
        color: 'rojo',
        entrada: null,
        salida: null,
      };
    }
    const { estado } = await this.calcularTardanza(idEmpleado, fecha);
    return {
      fecha: fechaSolo,
      diaSemana,
      estado,
      color: estado === 'puntual' ? 'verde' : 'amarillo',
      entrada: registro.entrada,
      salida: registro.salida,
    };
  }

  // ✅ Calendario mensual completo + métricas + actividad reciente (para EmpleadoLibretaModal)
  async obtenerCalendarioMensual(idEmpleado: bigint, anio: number, mes: number) {
    const diasDelMes = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
    const hoy = this.soloFecha(this.ahoraPeru());
    const dias: any[] = [];
    for (let d = 1; d <= diasDelMes; d++) {
      const fecha = new Date(Date.UTC(anio, mes - 1, d));
      if (fecha.getTime() > hoy.getTime()) {
        dias.push({
          fecha,
          diaSemana: this.diaSemanaDe(fecha),
          estado: 'none',
          color: 'gris',
          entrada: null,
          salida: null,
        });
        continue;
      }
      dias.push(await this.calcularDiaCalendario(idEmpleado, fecha));
    }

    const diasLaborales = dias.filter(
      (d) =>
        d.estado !== 'no_laborable' &&
        d.estado !== 'feriado' &&
        d.estado !== 'jornada_parcial' &&
        d.estado !== 'none',
    );
    const puntuales = diasLaborales.filter((d) => d.estado === 'puntual').length;
    const tardanzas = diasLaborales.filter((d) => d.estado === 'tardanza').length;
    const faltas = diasLaborales.filter((d) =>
      ['falta', 'justificado_pendiente'].includes(d.estado),
    ).length;
    const justificados = diasLaborales.filter((d) => d.estado === 'justificado').length;
    const totalEvaluados = diasLaborales.length;

    const pct = (n: number) =>
      totalEvaluados > 0 ? Math.round((n / totalEvaluados) * 1000) / 10 : 0;

    const metricas = {
      asistenciaPct: pct(puntuales + tardanzas + justificados),
      tardanzasPct: pct(tardanzas),
      ausenciasPct: pct(faltas),
    };

    const actividadReciente = dias
      .filter((d) => d.entrada || ['falta', 'justificado', 'justificado_pendiente'].includes(d.estado))
      .sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime())
      .slice(0, 10)
      .map((d) => ({
        fecha: d.fecha,
        estado: d.estado,
        entrada: d.entrada,
        salida: d.salida,
      }));

    return { dias, metricas, actividadReciente };
  }


  async recalcularReporteDiario(idEmpleado: bigint, fecha: Date) {
    const config = await this.getConfig();
    const breakLimite = config['break_limite_minutos'] ?? 15;
    const almuerzoLimite = config['almuerzo_limite_minutos'] ?? 45;
    const fechaSolo = this.soloFecha(fecha);
    const registro = await this.prisma.horario_registro.findFirst({
      where: { id_empleado: idEmpleado, fecha: fechaSolo },
    });
    const { minutos: tardanza } = await this.calcularTardanza(idEmpleado, fechaSolo);
    const feriado = await this.obtenerFeriadoDelDia(fechaSolo, idEmpleado);
    const esLaborable = await this.esDiaLaborable(idEmpleado, fechaSolo);
    const just = await this.obtenerJustificacionDelDia(idEmpleado, fechaSolo);
    const regla = await this.resolverReglaDia(idEmpleado, registro, fechaSolo);
    const { durBreak, durAlmuerzo } = this.calcularDuraciones(registro);
    const esperados = this.calcularMinutosEsperados(fechaSolo, regla, feriado);
    const inicioDia = new Date(fechaSolo.getTime());
    const finDia = new Date(fechaSolo.getTime() + 86_400_000);
    const banoUsado = await this.prisma.bano_turno.findFirst({
      where: {
        id_empleado: idEmpleado,
        hora_fin: { not: null },
        hora_inicio: { gte: inicioDia, lt: finDia },
      },
    });

    // ✅✅ Salida programada (hora del día)
    const horarioVig = await this.getHorarioVigente(idEmpleado, fechaSolo);
    const diaVig = horarioVig?.horario_dias?.find(
      (d: any) => d.dia_semana === this.diaSemanaDe(fechaSolo),
    );
    let salidaProgMs: number | null = null;
    if (diaVig?.hora_salida) {
      const mm = new Date(diaVig.hora_salida).toISOString().match(/T(\d{2}):(\d{2})/);
      if (mm) {
        salidaProgMs = Date.UTC(
          fechaSolo.getUTCFullYear(),
          fechaSolo.getUTCMonth(),
          fechaSolo.getUTCDate(),
          +mm[1],
          +mm[2],
        );
      }
    }

    // ✅✅ NUEVO MODELO: extras cuentan desde el INSTANTE DEL SÍ (inicio_extras)
    const aceptoExtras = !!registro?.acepto_extras;
    const inicioExtrasMs = registro?.inicio_extras
      ? new Date(registro.inicio_extras).getTime()
      : null;
    const entradaMs = registro?.entrada ? new Date(registro.entrada).getTime() : null;
    const salidaMs = registro?.salida ? new Date(registro.salida).getTime() : null;

    let horasLaboralesMin = 0;
    let horasExtrasMin = 0;

    if (entradaMs !== null && salidaMs !== null) {
      // ✅ LABORALES: tope en la hora programada (FINALIZADA, nunca tragan extras)
      const endLab = salidaProgMs !== null ? Math.min(salidaMs, salidaProgMs) : salidaMs;
      horasLaboralesMin = Math.max(
        0,
        Math.floor((endLab - entradaMs) / 60000) - durBreak - durAlmuerzo,
      );

      // ✅✅ EXTRAS: SOLO desde el instante del SÍ hasta la salida
      if (aceptoExtras && inicioExtrasMs !== null) {
        // Descontamos baños hechos DESPUÉS del instante del SÍ
        const banosExtras = await this.prisma.bano_turno.findMany({
          where: {
            id_empleado: idEmpleado,
            hora_inicio: {
              gte: new Date(inicioExtrasMs),
              lte: new Date(salidaMs),
            },
            hora_fin: { not: null },
          },
        });
        const minBanosExtras = banosExtras.reduce(
          (acc, b) =>
            acc +
            Math.floor(
              (new Date(b.hora_fin!).getTime() - new Date(b.hora_inicio).getTime()) / 60000,
            ),
          0,
        );
        horasExtrasMin = Math.max(
          0,
          Math.floor((salidaMs - inicioExtrasMs) / 60000) - minBanosExtras,
        );
      } else {
        horasExtrasMin = 0; // sin SÍ no hay extras, aunque se quede tarde
      }
    }

    const datos = {
      horas_laborales_minutos: horasLaboralesMin,
      tardanza_minutos: tardanza,
      horas_extras_minutos: horasExtrasMin,
      horas_faltantes_minutos: feriado?.horas_extras_aplica
        ? 0
        : Math.max(0, esperados - horasLaboralesMin),
      exceso_break: Math.max(0, durBreak - breakLimite),
      exceso_almuerzo: Math.max(0, durAlmuerzo - almuerzoLimite),
      es_feriado: !!feriado && feriado.tipo === 'feriado',
      es_no_laborable: feriado ? feriado.tipo === 'no_laborable' : !esLaborable,
      justificado: just?.estado === 'aprobado',
      break_usado: !!registro?.inicio_break,
      almuerzo_usado: !!registro?.inicio_almuerzo,
      bano_usado: !!banoUsado,
    };

    await this.prisma.reporte_diario_empleado.upsert({
      where: { id_empleado_fecha: { id_empleado: idEmpleado, fecha: fechaSolo } },
      create: { id_empleado: idEmpleado, fecha: fechaSolo, ...datos },
      update: datos,
    });
  }

  async obtenerEstadoDelDia(idEmpleado: bigint) {
    const hoy = this.soloFecha(this.ahoraPeru());
    const [registro, reporte, turnoBanoActivo, banoDiario] = await Promise.all([
      this.prisma.horario_registro.findFirst({
        where: { id_empleado: idEmpleado, fecha: hoy },
      }),
      this.prisma.reporte_diario_empleado.findFirst({
        where: { id_empleado: idEmpleado, fecha: hoy },
      }),
      this.prisma.bano_turno.findFirst({
        where: { id_empleado: idEmpleado, hora_fin: null },
      }),
      this.prisma.bano_diario.findFirst({
        where: { id_empleado: idEmpleado, fecha: hoy },
      }),
    ]);

    const config = await this.getConfig();
    const horario = await this.getHorarioVigente(idEmpleado, hoy);
    const dia = horario?.horario_dias?.find(
      (d: any) => d.dia_semana === this.diaSemanaDe(hoy),
    );
    return {
      registro,
      reporte,
      turnoBanoActivo,
      banoDiario,
      limites: {
        break_min: config['break_limite_minutos'] ?? 15,
        almuerzo_min: config['almuerzo_limite_minutos'] ?? 45,
        ventana_entrada_min: config['ventana_entrada_minutos'] ?? 5,
      },
      horarioHoy: dia
        ? {
          es_laborable: !!dia.es_laborable,
          hora_entrada: dia.hora_entrada
            ? new Date(dia.hora_entrada).toISOString()
            : null,
          hora_salida: dia.hora_salida
            ? new Date(dia.hora_salida).toISOString()
            : null,
        }
        : null,
    };
  }

  private async resolverReglaDia(idEmpleado: bigint, registro: any | null, fecha: Date) {
    const diaSemana = this.diaSemanaDe(fecha);
    if (registro?.id_horario) {
      const snap = await this.prisma.horario.findUnique({
        where: { id: registro.id_horario },
        include: { horario_dias: true },
      });
      const regla = snap?.horario_dias.find((d) => d.dia_semana === diaSemana);
      if (regla) return regla;
    }
    const horario = await this.getHorarioVigente(idEmpleado, fecha);
    return horario?.horario_dias.find((d: any) => d.dia_semana === diaSemana) ?? null;
  }

  private resolverReglaDiaSync(idEmpleado: bigint, registro: any, fecha: Date): any {
    void idEmpleado;
    void fecha;
    return registro?.__regla ?? null;
  }

  private async getHorarioVigente(idEmpleado: bigint, fecha: Date) {
    const fechaSolo = this.soloFecha(fecha);

    const det = await this.prisma.usuario_detalle.findUnique({
      where: { id_empleado: idEmpleado },
      select: { id_horario: true },
    });
    if (det?.id_horario) {
      const horarioActual = await this.prisma.horario.findUnique({
        where: { id: det.id_horario },
        include: { horario_dias: true },
      });
      if (horarioActual) return horarioActual;
    }

    const empHorario = await this.prisma.empleado_horario.findFirst({
      where: {
        id_empleado: idEmpleado,
        fecha_inicio: { lte: fechaSolo },
        OR: [{ fecha_fin: { gte: fechaSolo } }, { fecha_fin: null }],
      },
      include: { horario: { include: { horario_dias: true } } },
    });
    return empHorario?.horario ?? null;
  }

  private async getSalidaProgramada(
    idEmpleado: bigint,
    fecha: Date,
  ): Promise<Date | null> {
    const horario = await this.getHorarioVigente(idEmpleado, fecha);
    const dia = horario?.horario_dias?.find(
      (d: any) => d.dia_semana === this.diaSemanaDe(fecha),
    );
    if (!dia?.hora_salida) return null;
    const m = new Date(dia.hora_salida).toISOString().match(/T(\d{2}):(\d{2})/);
    if (!m) return null;
    return new Date(
      Date.UTC(fecha.getUTCFullYear(), fecha.getUTCMonth(), fecha.getUTCDate(), +m[1], +m[2]),
    );
  }

  private async esDiaLaborable(idEmpleado: bigint, fecha: Date): Promise<boolean> {
    const horario = await this.getHorarioVigente(idEmpleado, fecha);
    const diaSemana = this.diaSemanaDe(fecha);
    if (!horario) return diaSemana >= 1 && diaSemana <= 5;
    const hd = horario.horario_dias?.find((d) => d.dia_semana === diaSemana);
    return hd ? !!hd.es_laborable : (diaSemana >= 1 && diaSemana <= 5);
  }

  private async obtenerJustificacionDelDia(idEmpleado: bigint, fecha: Date) {
    const jd = await this.prisma.justificacion_dia.findFirst({
      where: {
        fecha,
        justificacion: {
          id_empleado: idEmpleado,
          estado: { in: ['aprobado', 'pendiente', 'rechazado'] },
        },
      },
      include: {
        justificacion: { select: { estado: true, tipo_justificacion: true } },
      },
    });
    return jd?.justificacion ?? null;
  }

  private async obtenerFeriadoDelDia(fecha: Date, idEmpleado: bigint) {
    const f = this.soloFecha(fecha);
    const rango = {
      fecha: { lte: f },
      OR: [{ fecha_fin: null, fecha: { gte: f } }, { fecha_fin: { gte: f } }],
    };
    const especifico = await this.prisma.feriado.findFirst({
      where: { ...rango, aplica_todos: false, id_empleado: idEmpleado },
    });
    if (especifico) return especifico;
    return this.prisma.feriado.findFirst({
      where: { ...rango, aplica_todos: true },
    });
  }
}