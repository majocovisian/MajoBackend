import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { EstadisticasGateway } from '../estadisticas/estadisticas.gateway';

const CUOTA_SEMANA_MIN = 2400; // 40h
const CUOTA_MES_MIN = 9600; // 160h
const LIMITE_BANO_SEG = 1200; // 20 min

@Injectable()
export class PracticanteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly estadisticasGateway: EstadisticasGateway,
  ) {}

  private notificarCambio(idEmpleado: bigint) {
    this.estadisticasGateway.notificarRegistroActualizado({
      id_empleado: idEmpleado.toString(),
    });
  }

  /* ────────── Tiempo (Perú) ─────────── */
  private ahoraPeru(): Date {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Lima',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(new Date());

    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '0';
    const h = get('hour') === '24' ? '0' : get('hour');

    return new Date(
      Date.UTC(
        +get('year'),
        +get('month') - 1,
        +get('day'),
        +h,
        +get('minute'),
        +get('second'),
      ),
    );
  }

  private key(d: Date): string {
    return d.toISOString().slice(0, 10);
  }

  private lunesDe(d: Date): Date {
    const x = new Date(d);
    const day = x.getUTCDay() || 7;
    x.setUTCDate(x.getUTCDate() - (day - 1));
    x.setUTCHours(0, 0, 0, 0);
    return x;
  }

  private segEntre(a: Date, b: Date): number {
    return Math.max(0, Math.floor((b.getTime() - a.getTime()) / 1000));
  }

  /* ────────── CÁLCULO DE MINUTOS TRABAJADOS ─────────── */
  private calcularMinutos(registro: any, now: Date): number {
    if (!registro.hora_entrada) return 0;

    const entrada = new Date(registro.hora_entrada);
    const salida = registro.hora_salida ? new Date(registro.hora_salida) : now;

    let totalSeg = this.segEntre(entrada, salida);

    // Restar break
    if (registro.inicio_break && registro.fin_break) {
      totalSeg -= this.segEntre(
        new Date(registro.inicio_break),
        new Date(registro.fin_break),
      );
    }

    // Restar almuerzo
    if (registro.inicio_almuerzo && registro.fin_almuerzo) {
      totalSeg -= this.segEntre(
        new Date(registro.inicio_almuerzo),
        new Date(registro.fin_almuerzo),
      );
    }

    // Restar baño acumulado
    totalSeg -= registro.tiempo_bano_seg || 0;

    return Math.max(0, Math.floor(totalSeg / 60));
  }

  /* ────────── OBTENER REGISTRO DE HOY ─────────── */
  private async obtenerHoy(idEmpleado: bigint, hoyKey: string) {
    return this.prisma.practicante_asistencia_diaria.findUnique({
      where: {
        id_empleado_fecha: {
          id_empleado: idEmpleado,
          fecha: new Date(hoyKey),
        },
      },
    });
  }

  /* ────────── ESTADO ─────────── */
  async estado(idEmpleado: bigint) {
    const now = this.ahoraPeru();
    const hoyKey = this.key(now);
    const lunes = this.lunesDe(now);
    const mesKey = hoyKey.slice(0, 7);

    // Registro de hoy
    const hoy = await this.obtenerHoy(idEmpleado, hoyKey);
    const minutosHoy = hoy ? this.calcularMinutos(hoy, now) : 0;

    // Minutos semana (últimos 7 días incluyendo hoy)
    const semanaRows = await this.prisma.practicante_asistencia_diaria.findMany(
      {
        where: {
          id_empleado: idEmpleado,
          fecha: { gte: lunes, lte: new Date(hoyKey) },
        },
        select: { minutos_trabajados: true, fecha: true },
      },
    );

    const minutosSemana =
      semanaRows.reduce((sum, r) => sum + (r.minutos_trabajados || 0), 0) +
      (hoy?.estado !== 'finalizado' ? minutosHoy : 0);

    // Minutos mes
    const mesRows = await this.prisma.practicante_asistencia_diaria.findMany({
      where: {
        id_empleado: idEmpleado,
        fecha: {
          gte: new Date(`${mesKey}-01`),
          lte: new Date(hoyKey),
        },
      },
      select: { minutos_trabajados: true },
    });

    const minutosMes =
      mesRows.reduce((sum, r) => sum + (r.minutos_trabajados || 0), 0) +
      (hoy?.estado !== 'finalizado' ? minutosHoy : 0);

    // Detección de pausa activa
    let pausaActiva: 'break' | 'almuerzo' | 'bano' | null = null;
    let pausaInicio: string | null = null;

    if (hoy?.estado === 'pausado') {
      if (hoy.inicio_break && !hoy.fin_break) {
        pausaActiva = 'break';
        pausaInicio = hoy.inicio_break.toISOString();
      } else if (hoy.inicio_almuerzo && !hoy.fin_almuerzo) {
        pausaActiva = 'almuerzo';
        pausaInicio = hoy.inicio_almuerzo.toISOString();
      } else if (hoy.ultimo_bano_ini && !hoy.ultimo_bano_fin) {
        pausaActiva = 'bano';
        pausaInicio = hoy.ultimo_bano_ini.toISOString();
      }
    }

    return {
      sesionAbierta: !!hoy?.hora_entrada && hoy.estado !== 'finalizado',
      diaFinalizado: hoy?.estado === 'finalizado',
      inicioSesionAbierta: hoy?.hora_entrada?.toISOString() ?? null,
      minutosHoy,
      minutosSemana,
      debidasSemana: Math.max(0, CUOTA_SEMANA_MIN - minutosSemana),
      minutosMes,
      debidasMes: Math.max(0, CUOTA_MES_MIN - minutosMes),
      extrasMes: Math.max(0, minutosMes - CUOTA_MES_MIN),
      pausaActiva,
      pausaInicio,
      breakUsado: !!hoy?.inicio_break,
      almuerzoUsado: !!hoy?.inicio_almuerzo,
      banoUsadoSeg: hoy?.tiempo_bano_seg || 0,
    };
  }

  /* ────────── ENTRADA ────────── */
  async entrada(idEmpleado: bigint) {
    const now = this.ahoraPeru();
    const hoyKey = this.key(now);
    const fechaHoy = new Date(hoyKey);

    const hoy = await this.obtenerHoy(idEmpleado, hoyKey);

    // Validaciones
    if (hoy?.hora_entrada && hoy.estado !== 'finalizado') {
      throw new BadRequestException('Ya tienes una sesión activa');
    }
    if (hoy?.estado === 'finalizado') {
      throw new BadRequestException('El día ya fue finalizado');
    }

    // Upsert: crear o actualizar registro de hoy
    const registro = await this.prisma.practicante_asistencia_diaria.upsert({
      where: {
        id_empleado_fecha: { id_empleado: idEmpleado, fecha: fechaHoy },
      },
      update: {
        hora_entrada: now,
        estado: 'activo',
        actualizado_en: now,
      },
      create: {
        id_empleado: idEmpleado,
        fecha: fechaHoy,
        hora_entrada: now,
        estado: 'activo',
      },
    });
    this.notificarCambio(idEmpleado);
    return registro;
  }

  /* ────────── PAUSAS ─────────── */
  async parar(
    idEmpleado: bigint,
    origen: 'break' | 'almuerzo' | 'bano' | 'parar_horas',
  ) {
    const now = this.ahoraPeru();
    const hoyKey = this.key(now);
    const hoy = await this.obtenerHoy(idEmpleado, hoyKey);

    if (!hoy?.hora_entrada) {
      throw new BadRequestException('No hay una sesión activa para pausar');
    }
    if (hoy.estado === 'finalizado') {
      throw new BadRequestException('El día ya fue finalizado');
    }
    if (hoy.estado === 'pausado') {
      throw new BadRequestException('Ya estás en una pausa');
    }

    const updateData: any = { estado: 'pausado', actualizado_en: now };

    switch (origen) {
      case 'break':
        if (hoy.inicio_break)
          throw new BadRequestException('Break ya usado hoy');
        updateData.inicio_break = now;
        break;

      case 'almuerzo':
        if (hoy.inicio_almuerzo)
          throw new BadRequestException('Almuerzo ya usado hoy');
        updateData.inicio_almuerzo = now;
        break;

      case 'bano':
        updateData.ultimo_bano_ini = now;
        break;

      case 'parar_horas':
        // No marca fin, solo cambia estado
        break;
    }

    const registro = await this.prisma.practicante_asistencia_diaria.update({
      where: {
        id_empleado_fecha: {
          id_empleado: idEmpleado,
          fecha: new Date(hoyKey),
        },
      },
      data: updateData,
    });
    this.notificarCambio(idEmpleado);
    return registro;
  }

  /* ────────── REANUDAR ─────────── */
  async reanudar(idEmpleado: bigint) {
    const now = this.ahoraPeru();
    const hoyKey = this.key(now);
    const hoy = await this.obtenerHoy(idEmpleado, hoyKey);

    if (!hoy || hoy.estado !== 'pausado') {
      throw new BadRequestException('No hay pausa activa para reanudar');
    }

    const updateData: any = { estado: 'activo', actualizado_en: now };

    // Cerrar la pausa correspondiente
    if (hoy.inicio_break && !hoy.fin_break) {
      updateData.fin_break = now;
    } else if (hoy.inicio_almuerzo && !hoy.fin_almuerzo) {
      updateData.fin_almuerzo = now;
    } else if (hoy.ultimo_bano_ini && !hoy.ultimo_bano_fin) {
      updateData.ultimo_bano_fin = now;
      // Acumular tiempo de baño
      const duracionBano = this.segEntre(new Date(hoy.ultimo_bano_ini), now);
      updateData.tiempo_bano_seg = {
        increment: duracionBano,
      };
    }

    // Recalcular minutos trabajados hasta ahora
    const updated = await this.prisma.practicante_asistencia_diaria.update({
      where: {
        id_empleado_fecha: {
          id_empleado: idEmpleado,
          fecha: new Date(hoyKey),
        },
      },
      data: updateData,
    });

    // Actualizar minutos trabajados con datos frescos
    const mins = this.calcularMinutos(updated, now);
    const registro = await this.prisma.practicante_asistencia_diaria.update({
      where: {
        id_empleado_fecha: {
          id_empleado: idEmpleado,
          fecha: new Date(hoyKey),
        },
      },
      data: { minutos_trabajados: mins },
    });
    this.notificarCambio(idEmpleado);
    return registro;
  }

  /* ────────── FINALIZAR DÍA ─────────── */
  async finalizarDia(idEmpleado: bigint) {
    const now = this.ahoraPeru();
    const hoyKey = this.key(now);
    const hoy = await this.obtenerHoy(idEmpleado, hoyKey);

    if (hoy?.estado === 'finalizado') {
      throw new BadRequestException('El día ya fue finalizado');
    }
    if (!hoy?.hora_entrada) {
      throw new BadRequestException('No has marcado entrada hoy');
    }

    // Si está en pausa, cerrar automáticamente
    const updateData: any = {
      hora_salida: now,
      estado: 'finalizado',
      actualizado_en: now,
    };

    if (hoy.estado === 'pausado') {
      if (hoy.inicio_break && !hoy.fin_break) updateData.fin_break = now;
      if (hoy.inicio_almuerzo && !hoy.fin_almuerzo)
        updateData.fin_almuerzo = now;
      if (hoy.ultimo_bano_ini && !hoy.ultimo_bano_fin) {
        updateData.ultimo_bano_fin = now;
        const duracionBano = this.segEntre(new Date(hoy.ultimo_bano_ini), now);
        updateData.tiempo_bano_seg = { increment: duracionBano };
      }
    }

    const updated = await this.prisma.practicante_asistencia_diaria.update({
      where: {
        id_empleado_fecha: {
          id_empleado: idEmpleado,
          fecha: new Date(hoyKey),
        },
      },
      data: updateData,
    });

    // Calcular minutos finales
    const mins = this.calcularMinutos(updated, now);
    const registro = await this.prisma.practicante_asistencia_diaria.update({
      where: {
        id_empleado_fecha: {
          id_empleado: idEmpleado,
          fecha: new Date(hoyKey),
        },
      },
      data: { minutos_trabajados: mins },
    });
    this.notificarCambio(idEmpleado);
    return registro;
  }

  /* ────────── ESTADÍSTICAS ────────── */
  async estadisticas(idEmpleado: bigint, periodo?: string) {
    const now = this.ahoraPeru();
    const hoyKey = this.key(now);
    const [anio, mes] = (periodo || hoyKey.slice(0, 7))
      .split('-')
      .map((n) => +n);
    const mesKey = `${anio}-${String(mes).padStart(2, '0')}`;

    const inicioMes = new Date(Date.UTC(anio, mes - 1, 1));
    const finMes = new Date(Date.UTC(anio, mes, 0));

    // Obtener todos los registros del mes
    const registros = await this.prisma.practicante_asistencia_diaria.findMany({
      where: {
        id_empleado: idEmpleado,
        fecha: { gte: inicioMes, lte: finMes },
      },
      orderBy: { fecha: 'asc' },
    });

    // Agrupar por día
    const minPorDia = new Map<string, number>();
    for (const r of registros) {
      const k = this.key(r.fecha);
      minPorDia.set(k, r.minutos_trabajados || 0);
    }

    // Justificaciones (manteniendo lógica anterior)
    const fechasJustificadas = new Set<string>();
    try {
      const jus = await (this.prisma as any).justificacion.findMany({
        where: { id_empleado: idEmpleado },
        select: { fecha: true, creado_en: true },
      });
      for (const j of jus) {
        const f = j.fecha ?? j.creado_en;
        if (f) fechasJustificadas.add(this.key(new Date(f)));
      }
    } catch {
      /* defensivo */
    }

    // Calendario mensual
    const calendario: { fecha: string; estado: string; minutos: number }[] = [];
    let faltas = 0;
    const diasMes = finMes.getUTCDate();

    for (let d = 1; d <= diasMes; d++) {
      const fecha = `${mesKey}-${String(d).padStart(2, '0')}`;
      const diaSemana = new Date(Date.UTC(anio, mes - 1, d)).getUTCDay();
      const minutos = minPorDia.get(fecha) ?? 0;

      let estado = 'libre';
      if (minutos > 0) estado = 'asistio';
      else if (fechasJustificadas.has(fecha)) estado = 'justificado';
      else if (fecha < hoyKey && diaSemana >= 1 && diaSemana <= 5) {
        estado = 'falto';
        faltas++;
      } else if (fecha === hoyKey) estado = 'hoy';
      else if (fecha > hoyKey) estado = 'futuro';

      calendario.push({ fecha, estado, minutos });
    }

    // Totales
    const horasLaboradasMin = [...minPorDia.values()].reduce(
      (a, b) => a + b,
      0,
    );
    const excesoBanoMin = Math.max(
      0,
      Math.ceil(
        (registros.reduce((s, r) => s + (r.tiempo_bano_seg || 0), 0) -
          LIMITE_BANO_SEG * diasMes) /
          60,
      ),
    );

    return {
      periodo: mesKey,
      cards: {
        asistencias: [...minPorDia.values()].filter((m) => m > 0).length,
        faltas,
        ausencias: faltas,
        horasLaboradasMin,
        horasDebidasMin: Math.max(0, CUOTA_MES_MIN - horasLaboradasMin),
        justificaciones: fechasJustificadas.size,
        excesoBanoMin,
        horasDeMasMin: Math.max(0, horasLaboradasMin - CUOTA_MES_MIN),
      },
      calendario,
    };
  }
}
