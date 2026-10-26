import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { EstadisticasGateway } from '../estadisticas/estadisticas.gateway';
import { CUOTA_MES_MIN, calcularArrastreMin } from './horas-arrastre.util';

const CUOTA_SEMANA_MIN = 2400;
const LIMITE_BANO_SEG = 1200;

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

  private abierta(ini: Date | null | undefined, fin: Date | null | undefined): boolean {
    return !!ini && (!fin || ini.getTime() > fin.getTime());
  }

  /* ────────── CÁLCULO DE MINUTOS TRABAJADOS ─────────── */
  private calcularMinutos(registro: any, now: Date): number {
    if (!registro.hora_entrada) return 0;

    const entrada = new Date(registro.hora_entrada);
    const fin = registro.hora_salida ? new Date(registro.hora_salida) : now;

    let totalSeg = this.segEntre(entrada, fin);

    if (registro.inicio_break) {
      const finBreak = registro.fin_break ? new Date(registro.fin_break) : fin;
      totalSeg -= this.segEntre(new Date(registro.inicio_break), finBreak);
    }

    if (registro.inicio_almuerzo) {
      const finAlmuerzo = registro.fin_almuerzo
        ? new Date(registro.fin_almuerzo)
        : fin;
      totalSeg -= this.segEntre(new Date(registro.inicio_almuerzo), finAlmuerzo);
    }

    totalSeg -= registro.tiempo_bano_seg || 0;
    if (this.abierta(registro.ultimo_bano_ini, registro.ultimo_bano_fin)) {
      totalSeg -= this.segEntre(new Date(registro.ultimo_bano_ini), fin);
    }

    totalSeg -= registro.tiempo_pausado_seg || 0;
    if (this.abierta(registro.ultimo_pausa_ini, registro.ultimo_pausa_fin)) {
      totalSeg -= this.segEntre(new Date(registro.ultimo_pausa_ini), fin);
    }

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

  private async arrastreMes(idEmpleado: bigint, mesKey: string) {
    const previos = await this.prisma.practicante_asistencia_diaria.findMany({
      where: {
        id_empleado: idEmpleado,
        fecha: { lt: new Date(`${mesKey}-01`) },
      },
      select: { fecha: true, minutos_trabajados: true },
    });
    return calcularArrastreMin(previos, mesKey);
  }

  /* ────────── ESTADO ─────────── */
  async estado(idEmpleado: bigint) {
    const now = this.ahoraPeru();
    const hoyKey = this.key(now);
    const lunes = this.lunesDe(now);
    const mesKey = hoyKey.slice(0, 7);

    const hoy = await this.obtenerHoy(idEmpleado, hoyKey);
    const minutosHoy = hoy ? this.calcularMinutos(hoy, now) : 0;

    const semanaRows = await this.prisma.practicante_asistencia_diaria.findMany(
      {
        where: {
          id_empleado: idEmpleado,
          fecha: { gte: lunes, lt: new Date(hoyKey) },
        },
        select: { minutos_trabajados: true },
      },
    );

    const minutosSemana =
      semanaRows.reduce((sum, r) => sum + (r.minutos_trabajados || 0), 0) +
      minutosHoy;

    const mesRows = await this.prisma.practicante_asistencia_diaria.findMany({
      where: {
        id_empleado: idEmpleado,
        fecha: {
          gte: new Date(`${mesKey}-01`),
          lt: new Date(hoyKey),
        },
      },
      select: { minutos_trabajados: true },
    });

    const minutosMes =
      mesRows.reduce((sum, r) => sum + (r.minutos_trabajados || 0), 0) +
      minutosHoy;

    const arrastreMin = await this.arrastreMes(idEmpleado, mesKey);
    const cuotaMes = CUOTA_MES_MIN + arrastreMin;

    let pausaActiva: 'break' | 'almuerzo' | 'bano' | 'tiempo' | null = null;
    let pausaInicio: string | null = null;

    if (hoy?.estado === 'pausado') {
      if (hoy.inicio_break && !hoy.fin_break) {
        pausaActiva = 'break';
        pausaInicio = hoy.inicio_break.toISOString();
      } else if (hoy.inicio_almuerzo && !hoy.fin_almuerzo) {
        pausaActiva = 'almuerzo';
        pausaInicio = hoy.inicio_almuerzo.toISOString();
      } else if (this.abierta(hoy.ultimo_bano_ini, hoy.ultimo_bano_fin)) {
        pausaActiva = 'bano';
        pausaInicio = hoy.ultimo_bano_ini!.toISOString();
      } else if (this.abierta(hoy.ultimo_pausa_ini, hoy.ultimo_pausa_fin)) {
        pausaActiva = 'tiempo';
        pausaInicio = hoy.ultimo_pausa_ini!.toISOString();
      }
    }

    return {
      sesionAbierta:
        !!hoy?.hora_entrada &&
        hoy.estado !== 'finalizado' &&
        pausaActiva !== 'tiempo',
      diaFinalizado: hoy?.estado === 'finalizado',
      inicioSesionAbierta: hoy?.hora_entrada?.toISOString() ?? null,
      minutosHoy,
      minutosSemana,
      debidasSemana: Math.max(0, CUOTA_SEMANA_MIN - minutosSemana),
      minutosMes,
      arrastreMes: arrastreMin,
      debidasMes: Math.max(0, cuotaMes - minutosMes),
      extrasMes: Math.max(0, minutosMes - cuotaMes),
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

    if (hoy?.hora_entrada && hoy.estado !== 'finalizado') {
      throw new BadRequestException('Ya tienes una sesión activa');
    }
    if (hoy?.estado === 'finalizado') {
      throw new BadRequestException('El día ya fue finalizado');
    }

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
        updateData.ultimo_pausa_ini = now;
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

    if (hoy.inicio_break && !hoy.fin_break) {
      updateData.fin_break = now;
    } else if (hoy.inicio_almuerzo && !hoy.fin_almuerzo) {
      updateData.fin_almuerzo = now;
    } else if (this.abierta(hoy.ultimo_bano_ini, hoy.ultimo_bano_fin)) {
      updateData.ultimo_bano_fin = now;
      const duracionBano = this.segEntre(new Date(hoy.ultimo_bano_ini!), now);
      updateData.tiempo_bano_seg = {
        increment: duracionBano,
      };
    } else if (this.abierta(hoy.ultimo_pausa_ini, hoy.ultimo_pausa_fin)) {
      updateData.ultimo_pausa_fin = now;
      const duracionPausa = this.segEntre(new Date(hoy.ultimo_pausa_ini!), now);
      updateData.tiempo_pausado_seg = {
        increment: duracionPausa,
      };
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

    const updateData: any = {
      hora_salida: now,
      estado: 'finalizado',
      actualizado_en: now,
    };

    if (hoy.estado === 'pausado') {
      if (hoy.inicio_break && !hoy.fin_break) updateData.fin_break = now;
      if (hoy.inicio_almuerzo && !hoy.fin_almuerzo)
        updateData.fin_almuerzo = now;
      if (this.abierta(hoy.ultimo_bano_ini, hoy.ultimo_bano_fin)) {
        updateData.ultimo_bano_fin = now;
        const duracionBano = this.segEntre(new Date(hoy.ultimo_bano_ini!), now);
        updateData.tiempo_bano_seg = { increment: duracionBano };
      }
      if (this.abierta(hoy.ultimo_pausa_ini, hoy.ultimo_pausa_fin)) {
        updateData.ultimo_pausa_fin = now;
        const duracionPausa = this.segEntre(new Date(hoy.ultimo_pausa_ini!), now);
        updateData.tiempo_pausado_seg = { increment: duracionPausa };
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

    const registros = await this.prisma.practicante_asistencia_diaria.findMany({
      where: {
        id_empleado: idEmpleado,
        fecha: { gte: inicioMes, lte: finMes },
      },
      orderBy: { fecha: 'asc' },
    });

    const minPorDia = new Map<string, number>();
    const registroPorDia = new Map<string, (typeof registros)[number]>();
    for (const r of registros) {
      const k = this.key(r.fecha);
      minPorDia.set(k, r.minutos_trabajados || 0);
      registroPorDia.set(k, r);
    }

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

    const calendario: {
      fecha: string;
      estado: string;
      minutos: number;
      entrada: string | null;
      inicioBreak: string | null;
      finBreak: string | null;
      inicioAlmuerzo: string | null;
      finAlmuerzo: string | null;
      salida: string | null;
      tiempoBanoSeg: number;
    }[] = [];
    let faltas = 0;
    const diasMes = finMes.getUTCDate();

    for (let d = 1; d <= diasMes; d++) {
      const fecha = `${mesKey}-${String(d).padStart(2, '0')}`;
      const diaSemana = new Date(Date.UTC(anio, mes - 1, d)).getUTCDay();
      const minutos = minPorDia.get(fecha) ?? 0;
      const r = registroPorDia.get(fecha);

      let estado = 'libre';
      if (minutos > 0) estado = 'asistio';
      else if (fechasJustificadas.has(fecha)) estado = 'justificado';
      else if (fecha < hoyKey && diaSemana >= 1 && diaSemana <= 5) {
        estado = 'falto';
        faltas++;
      } else if (fecha === hoyKey) estado = 'hoy';
      else if (fecha > hoyKey) estado = 'futuro';

      calendario.push({
        fecha,
        estado,
        minutos,
        entrada: r?.hora_entrada?.toISOString() ?? null,
        inicioBreak: r?.inicio_break?.toISOString() ?? null,
        finBreak: r?.fin_break?.toISOString() ?? null,
        inicioAlmuerzo: r?.inicio_almuerzo?.toISOString() ?? null,
        finAlmuerzo: r?.fin_almuerzo?.toISOString() ?? null,
        salida: r?.hora_salida?.toISOString() ?? null,
        tiempoBanoSeg: r?.tiempo_bano_seg ?? 0,
      });
    }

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

    const arrastreMin = await this.arrastreMes(idEmpleado, mesKey);
    const cuotaMes = CUOTA_MES_MIN + arrastreMin;

    return {
      periodo: mesKey,
      cards: {
        asistencias: [...minPorDia.values()].filter((m) => m > 0).length,
        faltas,
        ausencias: faltas,
        horasLaboradasMin,
        arrastreMin,
        horasDebidasMin: Math.max(0, cuotaMes - horasLaboradasMin),
        justificaciones: fechasJustificadas.size,
        excesoBanoMin,
        horasDeMasMin: Math.max(0, horasLaboradasMin - cuotaMes),
      },
      calendario,
    };
  }
}
