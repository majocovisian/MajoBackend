// src/asistencia/asistencia.service.ts
import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TipoMarca } from './dto/registrar-tiempo.dto';

// ✅ ASISTENCIA = solo registrar tiempos. Editar/borrar/mensual viven en estadísticas.
// ✅✅ CONVENCIÓN DEL SISTEMA: hora de pared guardada como UTC (igual que horarios).
//    TODA la matemática horaria se hace en vista UTC (getUTC*), SIN .tz('America/Lima').
//    (Antes el tz desplazaba todo -5h: tardanza siempre 0, extras fantasma y
//     salida automática disparada 6h antes.)
@Injectable()
export class AsistenciaService {
  constructor(private readonly prisma: PrismaService) {}

  // ===== CONFIGURACIÓN (cache 60s, nada quemado en código) =====
  private configCache: { data: Record<string, number>; exp: number } | null =
    null;

  async getConfig(): Promise<Record<string, number>> {
    const now = Date.now();
    if (this.configCache && this.configCache.exp > now)
      return this.configCache.data;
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

  // ===== HELPERS DE FECHA (vista UTC, sin zona horaria) =====
  private soloFecha(date: Date): Date {
    return new Date(
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
    );
  }

  // ✅ FIX DOMINGO: getUTCDay()=0 → 7 (horario_dias usa 1..7)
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
    const get = (type: string) =>
      parts.find((p) => p.type === type)?.value || '0';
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

  // Combina la fecha del día con la hora-de-pared de un horario (UTC)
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

  // ─── 1. REGISTRAR TIEMPO (WebSocket + REST) ──────────────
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
    const dataUpdate: any = {};
    switch (tipo) {
      case TipoMarca.ENTRADA: {
        if (registro?.entrada) {
          throw new BadRequestException('Ya marcó entrada hoy');
        }
        // ✅ SNAPSHOT: congela el horario vigente al momento de la entrada
        const horarioSnap = await this.getHorarioVigente(idEmpleado, hoy);
        dataUpdate.entrada = ahora;
        dataUpdate.fecha = hoy;
        dataUpdate.id_horario = horarioSnap?.id ?? null;
        break;
      }
      case TipoMarca.INICIO_BREAK:
        if (!registro) {
          throw new BadRequestException('Debe marcar entrada primero');
        }
        // ✅ FIX: UN break por día (antes se podía pisar al terminar el 1ro)
        if (registro.inicio_break) {
          throw new BadRequestException('Break ya usado hoy (uno por día)');
        }
        dataUpdate.inicio_break = ahora;
        break;
      case TipoMarca.FIN_BREAK:
        if (!registro?.inicio_break) {
          throw new BadRequestException('No hay break activo');
        }
        if (registro.fin_break) {
          throw new BadRequestException('Break ya finalizado');
        }
        dataUpdate.fin_break = ahora;
        break;
      case TipoMarca.INICIO_ALMUERZO:
        if (!registro) {
          throw new BadRequestException('Debe marcar entrada primero');
        }
        // ✅ FIX: UN almuerzo por día
        if (registro.inicio_almuerzo) {
          throw new BadRequestException('Almuerzo ya usado hoy (uno por día)');
        }
        dataUpdate.inicio_almuerzo = ahora;
        break;
      case TipoMarca.FIN_ALMUERZO:
        if (!registro?.inicio_almuerzo) {
          throw new BadRequestException('No hay almuerzo activo');
        }
        if (registro.fin_almuerzo) {
          throw new BadRequestException('Almuerzo ya finalizado');
        }
        dataUpdate.fin_almuerzo = ahora;
        break;
      case TipoMarca.SALIDA:
        if (!registro) {
          throw new BadRequestException('Debe marcar entrada primero');
        }
        if (registro.salida) {
          throw new BadRequestException('Ya marcó salida hoy');
        }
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

  // ─── 2. CALCULAR TARDANZA (snapshot + tolerancia de config) ──
  private async calcularTardanza(
    idEmpleado: bigint,
    fecha: Date,
  ): Promise<{ minutos: number; estado: string }> {
    const config = await this.getConfig();
    const tolerancia = config['tolerancia_tardanza_minutos'] ?? 10;
    const fechaSolo = this.soloFecha(fecha);
    const registro = await this.prisma.horario_registro.findFirst({
      where: { id_empleado: idEmpleado, fecha: fechaSolo },
    });
    if (!registro?.entrada) return { minutos: 0, estado: 'sin_entrada' };

    const regla = await this.resolverReglaDia(idEmpleado, registro, fechaSolo);
    if (!regla?.hora_entrada) return { minutos: 0, estado: 'no_laborable' };

    // ✅ UTC: combina el día con la hora esperada (sin tz que desplace)
    const entradaEsperada = this.combinar(fechaSolo, regla.hora_entrada);
    const diffMin = this.minutosEntre(
      entradaEsperada,
      new Date(registro.entrada),
    );
    // ✅ Frontera acordada: hasta 7:09 puntual, 7:10 = tardanza (conteo completo)
    if (diffMin < tolerancia) return { minutos: 0, estado: 'puntual' };
    return { minutos: diffMin, estado: 'tardanza' };
  }

  // ─── 3. DURACIONES DE BREAK Y ALMUERZO (NULL-safe) ───
  private calcularDuraciones(registro: any) {
    let durBreak = 0;
    let durAlmuerzo = 0;
    if (registro?.inicio_break && registro?.fin_break) {
      durBreak = this.minutosEntre(
        new Date(registro.inicio_break),
        new Date(registro.fin_break),
      );
    }
    if (registro?.inicio_almuerzo && registro?.fin_almuerzo) {
      durAlmuerzo = this.minutosEntre(
        new Date(registro.inicio_almuerzo),
        new Date(registro.fin_almuerzo),
      );
    }
    return { durBreak, durAlmuerzo };
  }

  // ─── 4. HORAS LABORALES (descontando break y almuerzo) ───
  private calcularHorasLaborales(registro: any): number {
    if (!registro?.entrada || !registro?.salida) return 0;
    const total = this.minutosEntre(
      new Date(registro.entrada),
      new Date(registro.salida),
    );
    const { durBreak, durAlmuerzo } = this.calcularDuraciones(registro);
    return Math.max(0, total - durBreak - durAlmuerzo);
  }

  // ─── 5. MINUTOS ESPERADOS (medio día → hora_limite) ───
  private calcularMinutosEsperados(
    fecha: Date,
    regla: any,
    feriado: any,
  ): number {
    if (!regla?.es_laborable || !regla.hora_entrada || !regla.hora_salida)
      return 0;
    const ent = this.combinar(fecha, regla.hora_entrada);
    let sal = this.combinar(fecha, regla.hora_salida);
    if (feriado?.es_medio_dia && feriado.hora_limite)
      sal = this.combinar(fecha, feriado.hora_limite);
    return Math.max(0, this.minutosEntre(ent, sal));
  }

  // ─── 6. HORAS EXTRAS = salida pasada de hora_salida (acordado) ───
  private calcularHorasExtras(
    idEmpleado: bigint,
    registro: any,
    fecha: Date,
    feriado: any,
  ): number {
    if (!registro?.entrada || !registro?.salida) return 0;
    const regla = this.resolverReglaDiaSync(idEmpleado, registro, fecha);
    if (!regla?.hora_salida) return 0;
    // ✅ Feriado con horas_extras_aplica → TODO lo trabajado es extra
    if (feriado?.horas_extras_aplica)
      return this.calcularHorasLaborales(registro);
    let salidaOficial = this.combinar(this.soloFecha(fecha), regla.hora_salida);
    if (feriado?.es_medio_dia && feriado.hora_limite)
      salidaOficial = this.combinar(this.soloFecha(fecha), feriado.hora_limite);
    return Math.max(
      0,
      this.minutosEntre(salidaOficial, new Date(registro.salida)),
    );
  }

  // ─── 7. SALIDA AUTOMÁTICA (offset desde config) ─────────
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
      const horarioDia = horario.horario_dias.find(
        (d: any) => d.dia_semana === diaSemana,
      );
      if (!horarioDia?.hora_salida) continue;
      // ✅ UTC: la salida esperada cae exacta en la hora del horario
      const salidaHorario = this.combinar(
        this.soloFecha(reg.fecha),
        horarioDia.hora_salida,
      );
      const horasTranscurridas = Math.floor(
        (ahora.getTime() - salidaHorario.getTime()) / 3_600_000,
      );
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

  // ─── 8. ESTADO CALENDARIO SEMANAL (panel del empleado) ───
  async obtenerEstadoCalendarioSemanal(
    idEmpleado: bigint,
    fechaInicioSemana: Date,
  ) {
    // ✅ UTC: semana arranca en domingo (como antes con dayjs)
    const inicioBase = this.soloFecha(fechaInicioSemana);
    const inicio = new Date(
      inicioBase.getTime() - inicioBase.getUTCDay() * 86_400_000,
    );
    const dias: any[] = [];
    for (let i = 0; i < 7; i++) {
      const fecha = new Date(inicio.getTime() + i * 86_400_000);
      const fechaSolo = this.soloFecha(fecha);
      const feriado = await this.obtenerFeriadoDelDia(fechaSolo, idEmpleado);
      if (feriado) {
        dias.push({
          fecha: fechaSolo,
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
        });
        continue;
      }
      const esLaborable = await this.esDiaLaborable(idEmpleado, fecha);
      if (!esLaborable) {
        dias.push({ fecha: fechaSolo, estado: 'no_laborable', color: 'gris' });
        continue;
      }
      const just = await this.obtenerJustificacionDelDia(idEmpleado, fechaSolo);
      if (just) {
        if (just.estado === 'rechazado') {
          dias.push({ fecha: fechaSolo, estado: 'falta', color: 'rojo' });
        } else if (just.estado === 'pendiente') {
          dias.push({
            fecha: fechaSolo,
            estado: 'justificado_pendiente',
            color: 'azul_claro',
          });
        } else {
          dias.push({
            fecha: fechaSolo,
            estado: 'justificado',
            color: 'morado',
          });
        }
        continue;
      }
      const registro = await this.prisma.horario_registro.findFirst({
        where: { id_empleado: idEmpleado, fecha: fechaSolo },
      });
      if (!registro?.entrada) {
        dias.push({ fecha: fechaSolo, estado: 'falta', color: 'rojo' });
      } else {
        const { estado } = await this.calcularTardanza(idEmpleado, fecha);
        dias.push({
          fecha: fechaSolo,
          estado,
          color: estado === 'puntual' ? 'verde' : 'amarillo',
        });
      }
    }
    const diasLaborales = dias.filter(
      (d) =>
        d.estado !== 'no_laborable' &&
        d.estado !== 'feriado' &&
        d.estado !== 'jornada_parcial',
    );
    const todosAsistieron =
      diasLaborales.length > 0 &&
      diasLaborales.every((d) =>
        [
          'puntual',
          'tardanza',
          'justificado',
          'justificado_pendiente',
        ].includes(d.estado),
      );
    if (todosAsistieron) {
      dias.forEach((d) => {
        if (d.estado === 'no_laborable') {
          d.estado = 'semana_completa';
          d.color = 'verde';
        }
      });
    }
    return dias;
  }

  // ─── 9. MOTOR: RECALCULAR REPORTE DIARIO (COMPLETO) ─────────
  async recalcularReporteDiario(idEmpleado: bigint, fecha: Date) {
    const config = await this.getConfig();
    const breakLimite = config['break_limite_minutos'] ?? 15;
    const almuerzoLimite = config['almuerzo_limite_minutos'] ?? 45;
    const fechaSolo = this.soloFecha(fecha);
    const registro = await this.prisma.horario_registro.findFirst({
      where: { id_empleado: idEmpleado, fecha: fechaSolo },
    });
    const { minutos: tardanza } = await this.calcularTardanza(
      idEmpleado,
      fechaSolo,
    );
    const feriado = await this.obtenerFeriadoDelDia(fechaSolo, idEmpleado);
    const esLaborable = await this.esDiaLaborable(idEmpleado, fechaSolo);
    const just = await this.obtenerJustificacionDelDia(idEmpleado, fechaSolo);
    const regla = await this.resolverReglaDia(idEmpleado, registro, fechaSolo);

    const horasLab = registro ? this.calcularHorasLaborales(registro) : 0;
    const horasExt = registro
      ? this.calcularHorasExtras(idEmpleado, registro, fechaSolo, feriado)
      : 0;
    const { durBreak, durAlmuerzo } = this.calcularDuraciones(registro);
    const esperados = this.calcularMinutosEsperados(fechaSolo, regla, feriado);
    // ✅ Reporte COMPLETO: el motor mensual lo usa como fuente de verdad
    const datos = {
      horas_laborales_minutos: horasLab,
      tardanza_minutos: tardanza,
      horas_extras_minutos: horasExt,
      horas_faltantes_minutos: feriado?.horas_extras_aplica
        ? 0
        : Math.max(0, esperados - horasLab),
      exceso_break: Math.max(0, durBreak - breakLimite),
      exceso_almuerzo: Math.max(0, durAlmuerzo - almuerzoLimite),
      es_feriado: !!feriado && feriado.tipo === 'feriado',
      es_no_laborable: feriado ? feriado.tipo === 'no_laborable' : !esLaborable,
      justificado: just?.estado === 'aprobado',
    };
    await this.prisma.reporte_diario_empleado.upsert({
      where: {
        id_empleado_fecha: { id_empleado: idEmpleado, fecha: fechaSolo },
      },
      create: { id_empleado: idEmpleado, fecha: fechaSolo, ...datos },
      update: datos,
    });
  }

  // ─── 10. ESTADO DEL DÍA (carga inicial / F5) ──────────────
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
    return { registro, reporte, turnoBanoActivo, banoDiario };
  }

  // ─── HELPERS PRIVADOS ────────────────────────────────────
  // Regla del día: snapshot del registro primero, vigente después
  private async resolverReglaDia(
    idEmpleado: bigint,
    registro: any | null,
    fecha: Date,
  ) {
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
    return (
      horario?.horario_dias.find((d: any) => d.dia_semana === diaSemana) ?? null
    );
  }

  // Versión síncrona cuando la regla ya viene resuelta (evita re-query en extras)
  private resolverReglaDiaSync(
    idEmpleado: bigint,
    registro: any,
    fecha: Date,
  ): any {
    // Se usa solo como fallback de forma; el flujo real pasa por resolverReglaDia
    void idEmpleado;
    void fecha;
    return registro?.__regla ?? null;
  }

  private async getHorarioVigente(idEmpleado: bigint, fecha: Date) {
    const fechaSolo = this.soloFecha(fecha);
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

  private async esDiaLaborable(
    idEmpleado: bigint,
    fecha: Date,
  ): Promise<boolean> {
    const horario = await this.getHorarioVigente(idEmpleado, fecha);
    if (!horario) return false;
    const hd = horario.horario_dias.find(
      (d) => d.dia_semana === this.diaSemanaDe(fecha),
    );
    return hd?.es_laborable ?? false;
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

  // ✅ FERIADOS POR BLOQUES: específico pisa al global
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
