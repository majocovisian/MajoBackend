import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TipoMarca } from './dto/registrar-tiempo.dto';
import { Cron, CronExpression } from "@nestjs/schedule";
import { minutosTardanza, reglaPorFecha } from '../horarios/regla-horario';
import { obtenerHorarioEmpleado } from '../horarios/horario-empleado';
import { EstadisticasService } from '../estadisticas/estadisticas.service';

@Injectable()
export class AsistenciaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly estadisticas: EstadisticasService,
  ) {}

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
        const ventana = configVentana['ventana_entrada_minutos'] ?? 10;
        const diaHoy = reglaPorFecha(horarioSnap?.horario_dias, this.diaSemanaDe(hoy), hoy);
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
    // Tolerancia fija en 0 (misma regla que Estadísticas: minutosTardanza).
    const fechaSolo = this.soloFecha(fecha);
    const registro = await this.prisma.horario_registro.findFirst({
      where: { id_empleado: idEmpleado, fecha: fechaSolo },
    });
    if (!registro?.entrada) return { minutos: 0, estado: 'sin_entrada' };
    const regla = await this.resolverReglaDia(idEmpleado, registro, fechaSolo);
    if (!regla?.hora_entrada) return { minutos: 0, estado: 'no_laborable' };
    const entradaEsperada = this.combinar(fechaSolo, regla.hora_entrada);
    const minutos = minutosTardanza(registro.entrada, entradaEsperada);
    return minutos > 0
      ? { minutos, estado: 'tardanza' }
      : { minutos: 0, estado: 'puntual' };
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
      const horarioDia = reglaPorFecha(horario.horario_dias, diaSemana, reg.fecha);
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
        ahora.getTime() >= salidaProg.getTime() + 60 * 60000
      ) {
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
    const cache = new Map<string, Record<string, any>>();
    for (let i = 0; i < 7; i++) {
      const fecha = new Date(inicio.getTime() + i * 86_400_000);
      const dia = await this.diaDesdeEstadisticas(idEmpleado, fecha, cache);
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

  /**
   * Día de calendario de asistencia. El ESTADO (puntual, tardanza, falta,
   * justificado, ...) NO se calcula aquí: sale de Estadísticas, que lo decide
   * con el horario que regía ese día. Así todos los calendarios coinciden.
   */
  private async diaDesdeEstadisticas(
    idEmpleado: bigint,
    fecha: Date,
    cache: Map<string, Record<string, any>>,
  ) {
    const fechaSolo = this.soloFecha(fecha);
    const anio = fechaSolo.getUTCFullYear();
    const mes = fechaSolo.getUTCMonth() + 1;
    const claveMes = `${anio}-${mes}`;
    let dias = cache.get(claveMes);
    if (!dias) {
      dias = await this.estadisticas.getDiasEstado(anio, mes, idEmpleado);
      cache.set(claveMes, dias);
    }
    const d = dias[fechaSolo.toISOString().slice(0, 10)];
    const estado = this.estadoCalendario(d?.estado);
    return {
      fecha: fechaSolo,
      diaSemana: this.diaSemanaDe(fechaSolo),
      estado,
      color: this.colorCalendario(estado, d?.feriado?.tipo),
      motivo: d?.feriado?.nombre,
      entrada: d?.entrada ? new Date(d.entrada) : null,
      salida: d?.salida ? new Date(d.salida) : null,
    };
  }

  private estadoCalendario(estado?: string): string {
    switch (estado) {
      case 'pendiente':
        return 'justificado_pendiente';
      case 'libre':
      case undefined:
        return 'none';
      default:
        return estado; // puntual, tardanza, falta, justificado, feriado, no_laborable
    }
  }

  private colorCalendario(estado: string, tipoFeriado?: string): string {
    switch (estado) {
      case 'puntual':
        return 'verde';
      case 'tardanza':
        return 'amarillo';
      case 'falta':
      case 'feriado':
        return 'rojo';
      case 'justificado':
        return 'morado';
      case 'justificado_pendiente':
        return 'azul_claro';
      case 'no_laborable':
        return tipoFeriado === 'no_laborable' ? 'naranja' : 'gris';
      default:
        return 'gris';
    }
  }

  async obtenerCalendarioMensual(idEmpleado: bigint, anio: number, mes: number) {
    const diasDelMes = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
    const dias: any[] = [];
    const cache = new Map<string, Record<string, any>>();
    for (let d = 1; d <= diasDelMes; d++) {
      const fecha = new Date(Date.UTC(anio, mes - 1, d));
      dias.push(await this.diaDesdeEstadisticas(idEmpleado, fecha, cache));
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

    // ✅ `dias` trae el mes completo con `diaSemana` (1=lunes..7=domingo) por día,
    // así que el frontend pagina directamente por semana calendario real (lunes a
    // domingo) en vez de recortar/filtrar una lista aparte (eso rompía la alineación
    // de semanas cuando había fines de semana o feriados sin marca de por medio).
    return { dias, metricas };
  }


  async recalcularReporteDiario(idEmpleado: bigint, fecha: Date) {
    const config = await this.getConfig();
    const breakLimite = config['break_limite_minutos'] ?? 15;
    const almuerzoLimite = config['almuerzo_limite_minutos'] ?? 40;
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

    const horarioVig = await this.getHorarioVigente(idEmpleado, fechaSolo);
    const diaVig = reglaPorFecha(horarioVig?.horario_dias, this.diaSemanaDe(fechaSolo), fechaSolo);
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

    const aceptoExtras = !!registro?.acepto_extras;
    const inicioExtrasMs = registro?.inicio_extras
      ? new Date(registro.inicio_extras).getTime()
      : null;
    const entradaMs = registro?.entrada ? new Date(registro.entrada).getTime() : null;
    const salidaMs = registro?.salida ? new Date(registro.salida).getTime() : null;

    let horasLaboralesMin = 0;
    let horasExtrasMin = 0;

    if (entradaMs !== null && salidaMs !== null) {
      const endLab = salidaProgMs !== null ? Math.min(salidaMs, salidaProgMs) : salidaMs;
      horasLaboralesMin = Math.max(
        0,
        Math.floor((endLab - entradaMs) / 60000) - durBreak - durAlmuerzo,
      );

      if (aceptoExtras && inicioExtrasMs !== null) {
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
        horasExtrasMin = 0;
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
    const dia = reglaPorFecha(horario?.horario_dias, this.diaSemanaDe(hoy), hoy);

    // El estado y la tardanza de hoy los da Estadísticas (fuente única de verdad):
    // el reporte guardado puede estar desactualizado.
    const hoyKey = hoy.toISOString().slice(0, 10);
    const ev = (
      await this.estadisticas.evaluarRango([idEmpleado], hoyKey, hoyKey)
    )
      .get(idEmpleado.toString())
      ?.get(hoyKey);
    return {
      registro,
      reporte: reporte
        ? { ...reporte, tardanza_minutos: ev?.tardanzaMinutos ?? reporte.tardanza_minutos }
        : reporte,
      estadoDia: ev?.estado ?? null,
      turnoBanoActivo,
      banoDiario,
      limites: {
        break_min: config['break_limite_minutos'] ?? 15,
        almuerzo_min: config['almuerzo_limite_minutos'] ?? 40,
        ventana_entrada_min: config['ventana_entrada_minutos'] ?? 10,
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
      const regla = reglaPorFecha(snap?.horario_dias, diaSemana, fecha);
      if (regla) return regla;
    }
    const horario = await this.getHorarioVigente(idEmpleado, fecha);
    return reglaPorFecha(horario?.horario_dias, diaSemana, fecha) ?? null;
  }

  private resolverReglaDiaSync(idEmpleado: bigint, registro: any, fecha: Date): any {
    void idEmpleado;
    void fecha;
    return registro?.__regla ?? null;
  }

  // Horario del empleado EN esa fecha (historial de asignaciones; el del perfil
  // solo como respaldo). La regla del día se obtiene luego con reglaPorFecha.
  private async getHorarioVigente(idEmpleado: bigint, fecha: Date) {
    return obtenerHorarioEmpleado(this.prisma, idEmpleado, this.soloFecha(fecha));
  }

  private async getSalidaProgramada(
    idEmpleado: bigint,
    fecha: Date,
  ): Promise<Date | null> {
    const horario = await this.getHorarioVigente(idEmpleado, fecha);
    const dia = reglaPorFecha(horario?.horario_dias, this.diaSemanaDe(fecha), fecha);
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
    const hd = reglaPorFecha(horario.horario_dias, diaSemana, fecha);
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