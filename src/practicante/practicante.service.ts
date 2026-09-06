import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

const CUOTA_SEMANA_MIN = 2400; // 40h
const CUOTA_MES_MIN = 9600;    // 160h

@Injectable()
export class PracticanteService {
  constructor(private readonly prisma: PrismaService) { }

  /* ─────────── Tiempo (Perú) ─────────── */
  private ahoraPeru(): Date {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Lima',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
    }).formatToParts(new Date());
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '0';
    const h = get('hour') === '24' ? '0' : get('hour');
    return new Date(Date.UTC(+get('year'), +get('month') - 1, +get('day'), +h, +get('minute'), +get('second')));
  }
  private key(d: Date): string { return d.toISOString().slice(0, 10); }
  private lunesDe(d: Date): Date {
    const x = new Date(d);
    const day = x.getUTCDay() || 7;
    x.setUTCDate(x.getUTCDate() - (day - 1));
    x.setUTCHours(0, 0, 0, 0);
    return x;
  }
  private minEntre(a: Date, b: Date): number {
    return Math.max(0, Math.floor((b.getTime() - a.getTime()) / 60000));
  }
  private segEntre(a: Date, b: Date): number {
    return Math.max(0, Math.floor((b.getTime() - a.getTime()) / 1000));
  }
  private minutosDe(s: any, now: Date): number {
    return s.abierta ? this.minEntre(new Date(s.inicio), now) : (s.minutos ?? 0);
  }

  /* ─────────── Auto-cierre de sesiones olvidadas (escritura RARA) ─────────── */
  private async cerrarOlvidadas(sesiones: any[], hoyKey: string) {
    for (const s of sesiones) {
      if (!s.abierta || this.key(new Date(s.inicio)) >= hoyKey) continue;
      const inicio = new Date(s.inicio);
      const fin = new Date(inicio);
      fin.setUTCHours(23, 59, 59, 0);
      const m = this.minEntre(inicio, fin);
      await this.prisma.practicante_sesion.update({
        where: { id: s.id },
        data: { abierta: false, fin, minutos: m, origen_cierre: 'auto' },
      });
      s.abierta = false; s.fin = fin; s.minutos = m; s.origen_cierre = 'auto';
    }
  }

  /* ─────────── Cierres lazy semanal/mensual ─────────── */
  private async cerrarPeriodos(idEmpleado: bigint, sesiones: any[], now: Date) {
    const lunesActual = this.lunesDe(now);

    const porSemana = new Map<string, number>();
    for (const s of sesiones) {
      const k = this.key(this.lunesDe(new Date(s.inicio)));
      porSemana.set(k, (porSemana.get(k) ?? 0) + this.minutosDe(s, now));
    }

    const cerradas = await this.prisma.practicante_resumen_semanal.findMany({
      where: { id_empleado: idEmpleado },
      select: { semana_inicio: true },
    });
    const cerradasSet = new Set(cerradas.map((c) => this.key(new Date(c.semana_inicio))));

    if (sesiones.length) {
      const primero = this.lunesDe(new Date(sesiones[0].inicio));
      for (const d = new Date(primero); d < lunesActual; d.setUTCDate(d.getUTCDate() + 7)) {
        const k = this.key(d);
        if (cerradasSet.has(k)) continue;
        const trabajados = porSemana.get(k) ?? 0;
        await this.prisma.practicante_resumen_semanal.create({
          data: {
            id_empleado: idEmpleado,
            semana_inicio: d,
            trabajados_min: trabajados,
            debidos_min: Math.max(0, CUOTA_SEMANA_MIN - trabajados),
            cerrado: true,
          },
        });
      }
    }

    if (now.getUTCDate() >= 8) {
      const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
      const pAnio = prev.getUTCFullYear();
      const pMes = prev.getUTCMonth() + 1;
      const existe = await this.prisma.practicante_resumen_mensual.findFirst({
        where: { id_empleado: idEmpleado, anio: pAnio, mes: pMes },
        select: { id: true },
      });
      if (!existe) {
        let trabajados = 0, debidos = 0;
        for (const [k, m] of porSemana) {
          const lunes = new Date(k);
          if (lunes.getUTCFullYear() === pAnio && lunes.getUTCMonth() + 1 === pMes) {
            trabajados += m;
            debidos += Math.max(0, CUOTA_SEMANA_MIN - m);
          }
        }
        await this.prisma.practicante_resumen_mensual.create({
          data: {
            id_empleado: idEmpleado,
            anio: pAnio,
            mes: pMes,
            trabajados_min: trabajados,
            debidos_min: debidos,
            extras_min: Math.max(0, trabajados - CUOTA_MES_MIN),
            cerrado: true,
          },
        });
      }
    }
  }

  /* ─────────── ESTADO ─────────── */
  async estado(idEmpleado: bigint) {
    const now = this.ahoraPeru();
    const hoyKey = this.key(now);

    const sesiones = await this.prisma.practicante_sesion.findMany({
      where: { id_empleado: idEmpleado },
      select: { id: true, fecha: true, minutos: true, abierta: true, inicio: true, fin: true, origen_cierre: true },
      orderBy: { inicio: 'asc' },
    });

    await this.cerrarOlvidadas(sesiones, hoyKey);
    await this.cerrarPeriodos(idEmpleado, sesiones, now);

    const lunes = this.lunesDe(now);
    const mesKey = hoyKey.slice(0, 7);
    let minutosHoy = 0, minutosSemana = 0, minutosMes = 0;
    for (const s of sesiones) {
      const fkey = this.key(new Date(s.inicio));
      const m = this.minutosDe(s, now);
      if (fkey === hoyKey) minutosHoy += m;
      if (new Date(s.inicio) >= lunes) minutosSemana += m;
      if (fkey.startsWith(mesKey)) minutosMes += m;
    }

    const sesionesHoy = sesiones.filter(
      (s) => this.key(new Date(s.inicio)) === hoyKey,
    );
    const hayAbierta = sesionesHoy.some((s) => s.abierta);
    const diaFinalizadoHoy = sesionesHoy.some(
      (s) => s.origen_cierre === 'finalizar_dia',
    );
    const ultimaCerrada = sesionesHoy
      .filter((s) => !s.abierta && s.fin)
      .sort((a, b) => new Date(b.fin!).getTime() - new Date(a.fin!).getTime())[0];

    let pausaActiva: 'break' | 'almuerzo' | 'bano' | null = null;
    if (
      !hayAbierta &&
      !diaFinalizadoHoy &&
      ultimaCerrada &&
      ['break', 'almuerzo', 'bano'].includes(String(ultimaCerrada.origen_cierre))
    ) {
      pausaActiva = ultimaCerrada.origen_cierre as any;
    }
    const pausaInicio =
      pausaActiva && ultimaCerrada?.fin
        ? new Date(ultimaCerrada.fin).toISOString()
        : null;

    const breakUsado = sesionesHoy.some((s) => s.origen_cierre === 'break');
    const almuerzoUsado = sesionesHoy.some((s) => s.origen_cierre === 'almuerzo');

    const ordenadasHoy = [...sesionesHoy].sort(
      (a, b) => new Date(a.inicio).getTime() - new Date(b.inicio).getTime(),
    );
    let banoUsadoSeg = 0;
    for (let i = 0; i < ordenadasHoy.length - 1; i++) {
      if (String(ordenadasHoy[i].origen_cierre) === 'bano' && ordenadasHoy[i].fin) {
        banoUsadoSeg += this.segEntre(
          new Date(ordenadasHoy[i].fin!),
          new Date(ordenadasHoy[i + 1].inicio),
        );
      }
    }

    return {
      sesionAbierta: sesiones.some((s) => s.abierta && this.key(new Date(s.inicio)) === hoyKey),
      diaFinalizado: sesiones.some((s) => this.key(new Date(s.inicio)) === hoyKey && s.origen_cierre === 'finalizar_dia'),
      inicioSesionAbierta: (sesiones.find((s) => s.abierta)?.inicio ?? null),
      minutosHoy,
      minutosSemana,
      debidasSemana: Math.max(0, CUOTA_SEMANA_MIN - minutosSemana),
      minutosMes,
      debidasMes: Math.max(0, CUOTA_MES_MIN - minutosMes),
      extrasMes: Math.max(0, minutosMes - CUOTA_MES_MIN),
      pausaActiva,
      breakUsado,
      almuerzoUsado,
      pausaInicio,
      banoUsadoSeg,
    };
  }

  /* ─────────── ACCIONES ─────────── */
  async entrada(idEmpleado: bigint) {
    const now = this.ahoraPeru();
    const hoyKey = this.key(now);

    const abierta = await this.prisma.practicante_sesion.findFirst({
      where: { id_empleado: idEmpleado, abierta: true },
      orderBy: { inicio: 'desc' },
    });
    if (abierta) {
      if (this.key(new Date(abierta.inicio)) === hoyKey)
        throw new BadRequestException('Ya tienes una sesión activa');
      const inicio = new Date(abierta.inicio);
      const fin = new Date(inicio); fin.setUTCHours(23, 59, 59, 0);
      await this.prisma.practicante_sesion.update({
        where: { id: abierta.id },
        data: { abierta: false, fin, minutos: this.minEntre(inicio, fin), origen_cierre: 'auto' },
      });
    }

    const finalizado = await this.prisma.practicante_sesion.findFirst({
      where: { id_empleado: idEmpleado, fecha: new Date(hoyKey), origen_cierre: 'finalizar_dia' },
      select: { id: true },
    });
    if (finalizado) throw new BadRequestException('El día ya fue finalizado');

    return this.prisma.practicante_sesion.create({
      data: { id_empleado: idEmpleado, fecha: new Date(hoyKey), inicio: now, abierta: true },
    });
  }

  async parar(
    idEmpleado: bigint,
    origen: 'pausa' | 'parar_horas' | 'break' | 'almuerzo' | 'bano',
  ) {
    const now = this.ahoraPeru();
    const abierta = await this.prisma.practicante_sesion.findFirst({
      where: { id_empleado: idEmpleado, abierta: true },
      orderBy: { inicio: 'desc' },
    });
    if (!abierta) throw new BadRequestException('No hay una sesión activa para pausar');
    return this.prisma.practicante_sesion.update({
      where: { id: abierta.id },
      data: { abierta: false, fin: now, minutos: this.minEntre(new Date(abierta.inicio), now), origen_cierre: origen },
    });
  }

  async finalizarDia(idEmpleado: bigint) {
    const now = this.ahoraPeru();
    const hoy = new Date(this.key(now));
    const sesionesHoy = await this.prisma.practicante_sesion.findMany({
      where: { id_empleado: idEmpleado, fecha: hoy },
    });
    if (sesionesHoy.some((s) => s.origen_cierre === 'finalizar_dia'))
      throw new BadRequestException('El día ya fue finalizado');
    const abierta = sesionesHoy.find((s) => s.abierta);
    if (abierta) {
      await this.prisma.practicante_sesion.update({
        where: { id: abierta.id },
        data: { abierta: false, fin: now, minutos: this.minEntre(new Date(abierta.inicio), now), origen_cierre: 'finalizar_dia' },
      });
    } else {
      await this.prisma.practicante_sesion.create({
        data: { id_empleado: idEmpleado, fecha: hoy, inicio: now, fin: now, minutos: 0, abierta: false, origen_cierre: 'finalizar_dia' },
      });
    }
    return { ok: true };
  }

  // ✅✅ BLOQUE E: estadísticas del practicante
  async estadisticas(idEmpleado: bigint, periodo?: string) {
    const now = this.ahoraPeru();
    const hoyKey = this.key(now);
    const [anio, mes] = (periodo || hoyKey.slice(0, 7)).split('-').map((n) => +n);
    const mesKey = `${anio}-${String(mes).padStart(2, '0')}`;
    const inicioMes = new Date(Date.UTC(anio, mes - 1, 1));
    const finMes = new Date(Date.UTC(anio, mes, 0));
    const esMesActual = hoyKey.startsWith(mesKey);

    const live = esMesActual ? await this.estado(idEmpleado) : null;

    // ✅✅ CORRECCIÓN: select ahora incluye fin y origen_cierre para el cálculo de exceso de baño
    const sesiones = await this.prisma.practicante_sesion.findMany({
      where: { id_empleado: idEmpleado, fecha: { gte: inicioMes, lte: finMes } },
      select: { fecha: true, minutos: true, abierta: true, inicio: true, fin: true, origen_cierre: true },
    });

    const minPorDia = new Map<string, number>();
    for (const s of sesiones) {
      const k = this.key(new Date(s.fecha));
      const m =
        s.abierta && k === hoyKey
          ? this.minEntre(new Date(s.inicio), now)
          : (s.minutos ?? 0);
      minPorDia.set(k, (minPorDia.get(k) ?? 0) + m);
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
    } catch { /* defensivo */ }

    let justificaciones = 0;
    for (const f of fechasJustificadas) if (f.startsWith(mesKey)) justificaciones++;

    // ✅ Exceso de baño: ahora sí tenemos fin y origen_cierre

    const ordenadas = [...sesiones].sort(
      (a, b) => new Date(a.inicio).getTime() - new Date(b.inicio).getTime(),
    );

    // ✅ Exceso de baño por día, en segundos → minutos redondeados hacia arriba
    const banoSegPorDia = new Map<string, number>();
    for (let i = 0; i < ordenadas.length - 1; i++) {
      if (String(ordenadas[i].origen_cierre) === 'bano' && ordenadas[i].fin) {
        const k = this.key(new Date(ordenadas[i].inicio));
        const pausaSeg = this.segEntre(
          new Date(ordenadas[i].fin!),
          new Date(ordenadas[i + 1].inicio),
        );
        banoSegPorDia.set(k, (banoSegPorDia.get(k) ?? 0) + pausaSeg);
      }
    }
    let excesoBanoMin = 0;
    for (const s of banoSegPorDia.values()) {
      excesoBanoMin += Math.ceil(Math.max(0, s - 1200) / 60); // 1200s = 20 min
    }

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
      else if (fecha < hoyKey && diaSemana >= 1 && diaSemana <= 5) { estado = 'falto'; faltas++; }
      else if (fecha === hoyKey) estado = 'hoy';
      else if (fecha > hoyKey) estado = 'futuro';
      calendario.push({ fecha, estado, minutos });
    }

    const semanas = await this.prisma.practicante_resumen_semanal.findMany({
      where: { id_empleado: idEmpleado, semana_inicio: { gte: inicioMes, lte: finMes } },
      select: { semana_inicio: true, debidos_min: true },
    });
    const lunesActualKey = this.key(this.lunesDe(now));
    let horasDebidasMin = esMesActual && live ? live.debidasSemana : 0;
    for (const s of semanas) {
      if (this.key(new Date(s.semana_inicio)) !== lunesActualKey) horasDebidasMin += s.debidos_min;
    }

    const resumenMensual = await this.prisma.practicante_resumen_mensual.findFirst({
      where: { id_empleado: idEmpleado, anio, mes },
      select: { extras_min: true },
    });
    const horasLaboradasMin = [...minPorDia.values()].reduce((a, b) => a + b, 0);
    const horasDeMasMin =
      resumenMensual?.extras_min ?? (esMesActual && live ? live.extrasMes : Math.max(0, horasLaboradasMin - 9600));

    return {
      periodo: mesKey,
      cards: {
        asistencias: [...minPorDia.values()].filter((m) => m > 0).length,
        faltas,
        ausencias: faltas,
        horasLaboradasMin,
        horasDebidasMin,
        justificaciones,
        excesoBanoMin,
        horasDeMasMin,
      },
      calendario,
    };
  }
}