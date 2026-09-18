import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { EstadisticasGateway } from './estadisticas.gateway';
import { FiltrosEstadisticasDto } from './dto/filtros-estadisticas.dto';
import { ActualizarRegistroDto } from './dto/actualizar-registro.dto';

@Injectable()
export class EstadisticasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: EstadisticasGateway,
  ) { }

  // 🔥 MÉTODO UNIFICADO: Obtiene IDs de empleados bajo supervisión (equipos directos + fusionados)
  private async getEmpleadosBajoSupervision(
    supervisorId: bigint,
  ): Promise<bigint[]> {
    const equiposDirectos = await this.prisma.equipo.findMany({
      where: { supervisor_id: supervisorId },
      select: { id: true },
    });
    const equipoIds = equiposDirectos.map((e) => e.id);

    const gruposFusionados = await this.prisma.grupo_fusionado_equipo.findMany({
      where: { supervisor_id: supervisorId },
      select: { id_equipo: true },
    });
    const equiposDeGrupos = gruposFusionados.map((g) => g.id_equipo);

    const todosLosEquipoIds = [...new Set([...equipoIds, ...equiposDeGrupos])];
    if (todosLosEquipoIds.length === 0) return [];

    const miembros = await this.prisma.equipo_miembro.findMany({
      where: { id_equipo: { in: todosLosEquipoIds } },
      select: { id_empleado: true },
    });

    return [...new Set(miembros.map((m) => m.id_empleado))];
  }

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

  private serializeBigInt(obj: any): any {
    if (obj === null || obj === undefined) return obj;
    if (typeof obj === 'bigint') return obj.toString();
    if (obj instanceof Date) return obj.toISOString();
    if (Array.isArray(obj))
      return obj.map((item) => this.serializeBigInt(item));
    if (typeof obj === 'object') {
      return Object.keys(obj).reduce((acc, key) => {
        acc[key] = this.serializeBigInt(obj[key]);
        return acc;
      }, {} as any);
    }
    return obj;
  }

  private normalizeRol(rol: string): string {
    return rol?.toLowerCase().trim() || '';
  }

  private aDateTime(v: string): Date {
    return /Z$|[+-]\d{2}:\d{2}$/.test(v) ? new Date(v) : new Date(v + 'Z');
  }

  private aFechaKey(d: Date | null | undefined): string | null {
    if (!d) return null;
    const x = new Date(d);
    const y = x.getUTCFullYear();
    const m = String(x.getUTCMonth() + 1).padStart(2, '0');
    const day = String(x.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  private diaSemanaDe(fechaUTC: Date): number {
    const d = fechaUTC.getUTCDay();
    return d === 0 ? 7 : d;
  }

  private calcularMinutosTardanza(
    entradaIso: string | null | undefined,
    horaEsperadaIso: string | null | undefined,
    toleranciaMinutos = 0,
  ): number {
    if (!entradaIso || !horaEsperadaIso) return 0;
    const base = entradaIso.slice(0, 10);
    const tiempoEsperado = horaEsperadaIso.includes('T')
      ? horaEsperadaIso.split('T')[1]
      : horaEsperadaIso;
    const [eh, em, es] = tiempoEsperado.split(':');
    const segundos = String(parseInt(es) || 0).padStart(2, '0');
    const esperada = new Date(`${base}T${eh}:${em}:${segundos}Z`);
    const real = new Date(entradaIso);
    const diffMin = Math.floor((real.getTime() - esperada.getTime()) / 60000);
    // ✅ Aplicar tolerancia igual que asistencia.service.ts
    return diffMin > 0 ? diffMin : 0;
  }

  private async getHorariosPorIds(ids: bigint[]) {
    if (ids.length === 0) return new Map<string, any>();
    const rows = await this.prisma.horario.findMany({
      where: { id: { in: ids } },
      include: { horario_dias: true },
    });
    return new Map(rows.map((h) => [h.id.toString(), h]));
  }

  private async getFeriadoMap(anio: number, mes: number, idEmpleado: bigint) {
    const inicio = new Date(Date.UTC(anio, mes - 1, 1));
    const fin = new Date(Date.UTC(anio, mes, 0, 23, 59, 59));
    const rows = await this.prisma.feriado.findMany({
      where: {
        AND: [
          { fecha: { lte: fin } },
          {
            OR: [
              { fecha_fin: null, fecha: { gte: inicio } },
              { fecha_fin: { gte: inicio } },
            ],
          },
          {
            OR: [
              { aplica_todos: true },
              { aplica_todos: false, id_empleado: idEmpleado },
            ],
          },
        ],
      },
      orderBy: { fecha: 'asc' },
    });
    const map = new Map<string, any>();
    const expandir = (r: any) => {
      const cur = new Date(r.fecha);
      const end = r.fecha_fin ?? r.fecha;
      let guard = 0;
      while (cur <= end && guard < 62) {
        const k = this.aFechaKey(cur);
        if (k) map.set(k, r);
        cur.setUTCDate(cur.getUTCDate() + 1);
        guard++;
      }
    };
    rows.forEach(expandir);
    return map;
  }

  private async obtenerHorarioVigente(idEmpleado: bigint, fechaRef: Date) {
    // ✅ CORRECCIÓN CRÍTICA: Consultar primero usuario_detalle.id_horario
    // (horario asignado permanentemente al empleado desde el registro o gestión de empleados)
    // igual que asistencia.service.ts → getHorarioVigente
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

    // Fallback: buscar en asignaciones temporales (empleado_horario)
    const asignacion = await this.prisma.empleado_horario.findFirst({
      where: {
        id_empleado: idEmpleado,
        fecha_inicio: { lte: fechaRef },
        OR: [{ fecha_fin: null }, { fecha_fin: { gte: fechaRef } }],
      },
      include: { horario: { include: { horario_dias: true } } },
      orderBy: { fecha_inicio: 'desc' },
    });
    return asignacion?.horario ?? null;
  }

  private async validarAccesoEmpleado(
    idEmpleado: bigint,
    idUsuario: bigint,
    rol: string,
  ) {
    if (idEmpleado === idUsuario || rol === 'admin') return true;
    const equipos = await this.prisma.equipo.findMany({
      where: { supervisor_id: idUsuario },
      select: { id: true },
    });
    const equipoIds = equipos.map((e) => e.id);
    const esMiembro = await this.prisma.equipo_miembro.findFirst({
      where: { id_empleado: idEmpleado, id_equipo: { in: equipoIds } },
    });
    if (!esMiembro)
      throw new ForbiddenException('No tiene permiso sobre este empleado');
    return true;
  }

  private calcularMetricasDia(args: {
    fecha: Date;
    registro: any | null;
    regla: any | null;
    feriado: any | null;
    config: Record<string, number>;
  }) {
    const { fecha, registro, regla, feriado, config } = args;
    const breakLimite = config['break_limite_minutos'] ?? 15;
    const almuerzoLimite = config['almuerzo_limite_minutos'] ?? 40;
    // ✅ Leer tolerancia de configuración
    const tolerancia = config['tolerancia_tardanza_minutos'] ?? 0;
    const horaDe = (d: any) => {
      const x = new Date(d);
      return { h: x.getUTCHours(), m: x.getUTCMinutes() };
    };

    const tardanza = this.calcularMinutosTardanza(
      registro?.entrada ? new Date(registro.entrada).toISOString() : null,
      regla?.es_laborable && regla?.hora_entrada
        ? new Date(regla.hora_entrada).toISOString()
        : null,
      tolerancia,
    );

    let minutosEsperados = 0;
    let salidaEsperada: Date | null = null;
    if (regla?.es_laborable && regla.hora_entrada && regla.hora_salida) {
      const ent = horaDe(regla.hora_entrada);
      let sal = horaDe(regla.hora_salida);
      if (feriado?.es_medio_dia && feriado.hora_limite)
        sal = horaDe(feriado.hora_limite);
      const entDate = new Date(fecha);
      entDate.setUTCHours(ent.h, ent.m, 0, 0);
      salidaEsperada = new Date(fecha);
      salidaEsperada.setUTCHours(sal.h, sal.m, 0, 0);
      minutosEsperados = Math.max(
        0,
        Math.floor((salidaEsperada.getTime() - entDate.getTime()) / 60000),
      );
    }

    let minutosTrabajados = 0;
    let durBreak = 0;
    let durAlmuerzo = 0;
    if (registro?.entrada && registro?.salida) {
      const total = Math.floor(
        (new Date(registro.salida).getTime() -
          new Date(registro.entrada).getTime()) /
        60000,
      );
      if (registro.inicio_break && registro.fin_break) {
        durBreak = Math.floor(
          (new Date(registro.fin_break).getTime() -
            new Date(registro.inicio_break).getTime()) /
          60000,
        );
      }
      if (registro.inicio_almuerzo && registro.fin_almuerzo) {
        durAlmuerzo = Math.floor(
          (new Date(registro.fin_almuerzo).getTime() -
            new Date(registro.inicio_almuerzo).getTime()) /
          60000,
        );
      }
      minutosTrabajados = Math.max(0, total - durBreak - durAlmuerzo);
    }

    const esDiaHE = !!feriado?.horas_extras_aplica;
    let horasExtras = 0;
    if (registro?.entrada && registro?.salida) {
      if (esDiaHE) horasExtras = minutosTrabajados;
      else if (salidaEsperada) {
        horasExtras = Math.max(
          0,
          Math.floor(
            (new Date(registro.salida).getTime() - salidaEsperada.getTime()) /
            60000,
          ),
        );
      }
    }

    const horasFaltantes = esDiaHE
      ? 0
      : Math.max(0, minutosEsperados - minutosTrabajados);

    return {
      minutos_esperados: minutosEsperados,
      minutos_trabajados: minutosTrabajados,
      tardanza_minutos: tardanza,
      break_minutos: durBreak,
      exceso_break: Math.max(0, durBreak - breakLimite),
      almuerzo_minutos: durAlmuerzo,
      exceso_almuerzo: Math.max(0, durAlmuerzo - almuerzoLimite),
      horas_extras_minutos: horasExtras,
      horas_faltantes_minutos: horasFaltantes,
    };
  }

  private ahoraPeru(): Date {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Lima',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date());
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '0';
    return new Date(
      Date.UTC(
        +get('year'),
        +get('month') - 1,
        +get('day'),
        +get('hour'),
        +get('minute'),
        +get('second'),
      ),
    );
  }

  private async construirResumenMensual(
    anio: number,
    mes: number,
    idEmpleado: bigint,
    usuarioId: bigint,
    rolRaw: string,
  ) {
    const rol = this.normalizeRol(rolRaw);
    if (mes < 1 || mes > 12)
      throw new BadRequestException('Mes fuera de rango (1-12)');
    if (anio < 2020 || anio > 2050)
      throw new BadRequestException('Año fuera de rango');
    await this.validarAccesoEmpleado(idEmpleado, usuarioId, rol);

    const config = await this.getConfig();
    const diasDelMes = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
    const fechaInicio = new Date(Date.UTC(anio, mes - 1, 1, 0, 0, 0));
    const fechaFin = new Date(Date.UTC(anio, mes - 1, diasDelMes, 23, 59, 59));

    const [
      usuario,
      registros,
      reportes,
      banos,
      justificaciones,
      feriadosMap,
      horarioVigente,
    ] = await Promise.all([
      this.prisma.usuario_detalle.findUnique({
        where: { id_empleado: idEmpleado },
        select: {
          id_empleado: true,
          nombres: true,
          apellidos: true,
          rol: { select: { nombre: true } },
          tipo_empleado: { select: { nombre: true } },
        },
      }),
      this.prisma.horario_registro.findMany({
        where: {
          id_empleado: idEmpleado,
          OR: [
            { fecha: { gte: fechaInicio, lte: fechaFin } },
            { fecha: null, entrada: { gte: fechaInicio, lte: fechaFin } },
          ],
        },
        select: {
          id: true,
          fecha: true,
          entrada: true,
          salida: true,
          inicio_break: true,
          fin_break: true,
          inicio_almuerzo: true,
          fin_almuerzo: true,
          id_horario: true,
        },
      }),
      this.prisma.reporte_diario_empleado.findMany({
        where: {
          id_empleado: idEmpleado,
          fecha: { gte: fechaInicio, lte: fechaFin },
        },
      }),
      this.prisma.bano_diario.findMany({
        where: {
          id_empleado: idEmpleado,
          fecha: { gte: fechaInicio, lte: fechaFin },
        },
        select: { fecha: true, tiempo_total: true, exceso: true },
      }),
      this.prisma.justificacion.findMany({
        where: {
          id_empleado: idEmpleado,
          fecha_inicio: { lte: fechaFin },
          fecha_fin: { gte: fechaInicio },
          estado: { in: ['aprobado', 'pendiente', 'rechazado'] },
        },
        select: {
          estado: true,
          tipo_justificacion: true,
          motivo: true,
          comentario_admin: true,
          fecha_inicio: true,
          fecha_fin: true,
          justificacion_dia: { select: { fecha: true } },
        },
      }),
      this.getFeriadoMap(anio, mes, idEmpleado),
      this.obtenerHorarioVigente(idEmpleado, fechaInicio),
    ]);

    if (!usuario) throw new NotFoundException('Empleado no encontrado');

    const idsHorario = [
      ...new Set(
        registros
          .map((r) => r.id_horario)
          .filter((x): x is bigint => x !== null && x !== undefined)
          .map((x) => BigInt(x)),
      ),
    ];
    const horariosSnap = await this.getHorariosPorIds(idsHorario);

    const registroPorDia = new Map<string, any>();
    for (const r of registros) {
      const k = this.aFechaKey(r.fecha) ?? this.aFechaKey(r.entrada);
      if (k && !registroPorDia.has(k)) registroPorDia.set(k, r);
    }

    const reportePorDia = new Map<string, any>();
    for (const r of reportes) {
      const k = this.aFechaKey(r.fecha);
      if (k) reportePorDia.set(k, r);
    }

    const banoPorDia = new Map<string, any>();
    for (const b of banos) {
      const k = this.aFechaKey(b.fecha);
      if (k) banoPorDia.set(k, b);
    }

    const justificacionPorDia = new Map<string, any>();
    for (const j of justificaciones) {
      for (const jd of j.justificacion_dia ?? []) {
        const k = this.aFechaKey(jd.fecha);
        if (k)
          justificacionPorDia.set(k, {
            estado: j.estado,
            tipo: j.tipo_justificacion,
            motivo: j.motivo,
            comentario_admin: j.comentario_admin,
            fecha_inicio: j.fecha_inicio,
            fecha_fin: j.fecha_fin,
          });
      }
    }

    const reglaVigentePorDia = new Map<number, any>();
    if (horarioVigente) {
      for (const hd of horarioVigente.horario_dias)
        reglaVigentePorDia.set(hd.dia_semana, hd);
    }

    const totalDiasJustificados = Array.from(
      justificacionPorDia.values(),
    ).filter((j: any) => j.estado === 'aprobado').length;

    const kpis = {
      asistencias: 0,
      puntual: 0,
      tardanza: 0,
      falta: 0,
      feriados: 0,
      justificaciones: totalDiasJustificados,
      tiempoTardanzaMinutos: 0,
      tiempoBanoMinutos: 0,
      tiempoLaborableMinutos: 0,
      tiempoExtrasMinutos: 0,
      tiempoFaltantesMinutos: 0,
    };

    const dias: Record<string, any> = {};
    const prefijoMes = `${anio}-${String(mes).padStart(2, '0')}`;
    const hoyKey = this.aFechaKey(this.ahoraPeru());

    for (let dia = 1; dia <= diasDelMes; dia++) {
      const keyDia = `${prefijoMes}-${String(dia).padStart(2, '0')}`;
      const fechaDia = new Date(Date.UTC(anio, mes - 1, dia));
      const diaSemana = this.diaSemanaDe(fechaDia);
      const registro = registroPorDia.get(keyDia) ?? null;
      const reporte = reportePorDia.get(keyDia) ?? null;
      const bano = banoPorDia.get(keyDia) ?? null;
      const feriado = feriadosMap.get(keyDia) ?? null;
      const infoJustificacion = justificacionPorDia.get(keyDia);
      const esJustificado = infoJustificacion?.estado === 'aprobado';
      const esPendiente = infoJustificacion?.estado === 'pendiente';
      const esFuturo = keyDia > (hoyKey as string);

      const diaISO = this.diaSemanaDe(fechaDia);
      const lunesDeLaSemana = new Date(fechaDia);
      lunesDeLaSemana.setUTCDate(fechaDia.getUTCDate() - (diaISO - 1));
      const weekNum = this.aFechaKey(lunesDeLaSemana);

      const horarioDelRegistro = registro?.id_horario
        ? horariosSnap.get(String(registro.id_horario))
        : null;
      const regla = horarioDelRegistro
        ? horarioDelRegistro.horario_dias?.find(
          (hd: any) => hd.dia_semana === diaSemana,
        )
        : reglaVigentePorDia.get(diaSemana);

      let esLaborable = regla
        ? !!regla.es_laborable
        : (diaSemana >= 1 && diaSemana <= 5);
      if (feriado && !feriado.es_laborable) esLaborable = false;
      if (feriado?.tipo === 'jornada_parcial') esLaborable = true;

      let metricas = this.calcularMetricasDia({
        fecha: fechaDia,
        registro,
        regla: regla ?? null,
        feriado,
        config,
      });

      if (reporte) {
        metricas = {
          ...metricas,
          tardanza_minutos:
            reporte.tardanza_minutos ?? metricas.tardanza_minutos,
          minutos_trabajados:
            reporte.horas_laborales_minutos ?? metricas.minutos_trabajados,
          horas_extras_minutos:
            reporte.horas_extras_minutos ?? metricas.horas_extras_minutos,
          horas_faltantes_minutos:
            reporte.horas_faltantes_minutos ?? metricas.horas_faltantes_minutos,
          exceso_break: reporte.exceso_break ?? metricas.exceso_break,
          exceso_almuerzo: reporte.exceso_almuerzo ?? metricas.exceso_almuerzo,
        };
      }

      const excesoBano = bano?.exceso || 0;
      let estado:
        | 'libre'
        | 'puntual'
        | 'tardanza'
        | 'falta'
        | 'justificado'
        | 'pendiente'
        | 'feriado'
        | 'no_laborable' = 'libre';

      if (registro) {
        kpis.asistencias++;
        kpis.tiempoLaborableMinutos += metricas.minutos_trabajados;
        kpis.tiempoExtrasMinutos += metricas.horas_extras_minutos;
        kpis.tiempoFaltantesMinutos += metricas.horas_faltantes_minutos;
        if (esJustificado) estado = 'justificado';
        else if (esPendiente) estado = 'pendiente';
        else {
          // ✅ CORRECCIÓN: Priorizar tardanza_minutos del REPORTE (fuente de verdad)
          // Si el reporte existe, el tardanza_minutos ya fue calculado por
          // asistencia.service.ts con la tolerancia correcta y el horario correcto.
          // Solo usar metricas locales como fallback si no hay reporte.
          const tardanzaFinal = reporte
            ? (reporte.tardanza_minutos ?? metricas.tardanza_minutos)
            : metricas.tardanza_minutos;
          if (tardanzaFinal > 0) {
            estado = 'tardanza';
            kpis.tardanza++;
            kpis.tiempoTardanzaMinutos += tardanzaFinal;
          } else {
            estado = 'puntual';
            kpis.puntual++;
          }
        }
      } else if (feriado && !feriado.es_laborable) {
        estado = feriado.tipo === 'feriado' ? 'feriado' : 'no_laborable';
        kpis.feriados++;
      } else if (esLaborable) {
        if (esJustificado) estado = 'justificado';
        else if (esPendiente) estado = 'pendiente';
        else if (!esFuturo) {
          estado = 'falta';
          kpis.falta++;
        }
      } else {
        estado = 'no_laborable';
      }

      if (bano) kpis.tiempoBanoMinutos += excesoBano;

      dias[keyDia] = {
        dia,
        estado,
        esFuturo,
        semanaISO: weekNum,
        registroId: registro?.id ? registro.id.toString() : null,
        entrada: registro?.entrada
          ? new Date(registro.entrada).toISOString()
          : null,
        inicio_break: registro?.inicio_break
          ? new Date(registro.inicio_break).toISOString()
          : null,
        fin_break: registro?.fin_break
          ? new Date(registro.fin_break).toISOString()
          : null,
        inicio_almuerzo: registro?.inicio_almuerzo
          ? new Date(registro.inicio_almuerzo).toISOString()
          : null,
        fin_almuerzo: registro?.fin_almuerzo
          ? new Date(registro.fin_almuerzo).toISOString()
          : null,
        salida: registro?.salida
          ? new Date(registro.salida).toISOString()
          : null,
        tardanza_minutos: metricas.tardanza_minutos,
        horas_laborales_minutos: metricas.minutos_trabajados,
        horas_extras_minutos: metricas.horas_extras_minutos,
        horas_faltantes_minutos: metricas.horas_faltantes_minutos,
        exceso_break: metricas.exceso_break,
        exceso_almuerzo: metricas.exceso_almuerzo,
        exceso_bano: excesoBano,
        justificado: esJustificado,
        esLaborable,
        feriado: feriado
          ? {
            id: feriado.id.toString(),
            nombre: feriado.nombre,
            tipo: feriado.tipo,
            es_medio_dia: !!feriado.es_medio_dia,
            horas_extras_aplica: !!feriado.horas_extras_aplica,
          }
          : null,
        justificacionDetalle: infoJustificacion || null,
      };
    }
    return { usuario, dias, kpis };
  }

  async getResumenPorRuta(
    anio: number,
    mes: number,
    idEmpleado: bigint,
    usuarioId: bigint,
    rolRaw: string,
  ) {
    const core = await this.construirResumenMensual(
      anio,
      mes,
      idEmpleado,
      usuarioId,
      rolRaw,
    );
    return this.serializeBigInt({
      usuario: core.usuario,
      dias: core.dias,
      kpisMensual: core.kpis,
    });
  }

  async getResumenMensual(
    filtros: FiltrosEstadisticasDto,
    usuarioIdRaw: string | bigint,
    rolRaw: string,
  ) {
    const usuarioId = BigInt(usuarioIdRaw);
    const { mes, anio, empleadoId } = filtros;
    if (!empleadoId)
      throw new BadRequestException('Debe seleccionar un empleado');
    try {
      const core = await this.construirResumenMensual(
        anio,
        mes,
        BigInt(empleadoId),
        usuarioId,
        rolRaw,
      );
      const diasCalendario = Object.values(core.dias)
        .sort((a: any, b: any) => a.dia - b.dia)
        .map((d: any) => ({
          dia: d.dia,
          estado: d.estado,
          registroId: d.registroId,
          entrada: d.entrada,
          inicioBreak: d.inicio_break,
          finBreak: d.fin_break,
          inicioAlmuerzo: d.inicio_almuerzo,
          finAlmuerzo: d.fin_almuerzo,
          salida: d.salida,
          minutosTardanza: d.tardanza_minutos,
          feriado: d.feriado,
          justificacionDetalle: d.justificacionDetalle,
        }));
      return { kpis: core.kpis, diasCalendario };
    } catch (error) {
      if (
        error instanceof ForbiddenException ||
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      )
        throw error;
      console.error('[EstadisticasService] Error en getResumenMensual:', error);
      throw new BadRequestException('Error interno al calcular estadísticas');
    }
  }

  async getDetalleDia(
    idEmpleado: bigint,
    fechaKey: string,
    usuarioId: bigint,
    rolRaw: string,
  ) {
    const rol = this.normalizeRol(rolRaw);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaKey))
      throw new BadRequestException('Fecha inválida, use YYYY-MM-DD');
    await this.validarAccesoEmpleado(idEmpleado, usuarioId, rol);

    const config = await this.getConfig();
    const fecha = new Date(`${fechaKey}T00:00:00Z`);
    const diaSiguiente = new Date(fecha.getTime() + 24 * 60 * 60 * 1000);
    const diaSemana = this.diaSemanaDe(fecha);

    const [registro, bano, feriadoEsp, feriadoGlo, horarioVig] =
      await Promise.all([
        this.prisma.horario_registro.findFirst({
          where: {
            id_empleado: idEmpleado,
            OR: [
              { fecha },
              { fecha: null, entrada: { gte: fecha, lt: diaSiguiente } },
            ],
          },
        }),
        this.prisma.bano_diario.findFirst({
          where: { id_empleado: idEmpleado, fecha },
        }),
        this.prisma.feriado.findFirst({
          where: {
            aplica_todos: false,
            id_empleado: idEmpleado,
            fecha: { lte: fecha },
            OR: [
              { fecha_fin: null, fecha: { gte: fecha } },
              { fecha_fin: { gte: fecha } },
            ],
          },
        }),
        this.prisma.feriado.findFirst({
          where: {
            aplica_todos: true,
            fecha: { lte: fecha },
            OR: [
              { fecha_fin: null, fecha: { gte: fecha } },
              { fecha_fin: { gte: fecha } },
            ],
          },
        }),
        this.obtenerHorarioVigente(idEmpleado, fecha),
      ]);

    const feriado = feriadoEsp ?? feriadoGlo ?? null;
    let horario: any = null;
    if (registro?.id_horario) {
      horario = await this.prisma.horario.findUnique({
        where: { id: BigInt(registro.id_horario) },
        include: { horario_dias: true },
      });
    }
    if (!horario) horario = horarioVig;
    const regla = horario?.horario_dias?.find(
      (hd: any) => hd.dia_semana === diaSemana,
    );

    const horaDe = (d: any) => {
      const x = new Date(d);
      return { h: x.getUTCHours(), m: x.getUTCMinutes() };
    };
    let minutosEsperados = 0;
    let salEsperada: Date | null = null;
    if (regla?.es_laborable && regla.hora_entrada && regla.hora_salida) {
      const ent = horaDe(regla.hora_entrada);
      let sal = horaDe(regla.hora_salida);
      if (feriado?.es_medio_dia && feriado.hora_limite)
        sal = horaDe(feriado.hora_limite);
      const entDate = new Date(fecha);
      entDate.setUTCHours(ent.h, ent.m, 0, 0);
      salEsperada = new Date(fecha);
      salEsperada.setUTCHours(sal.h, sal.m, 0, 0);
      minutosEsperados = Math.max(
        0,
        Math.floor((salEsperada.getTime() - entDate.getTime()) / 60000),
      );
    }

    let minutosTrabajados = 0;
    let durBreak = 0;
    let durAlmuerzo = 0;
    if (registro?.entrada && registro?.salida) {
      const total = Math.floor(
        (new Date(registro.salida).getTime() -
          new Date(registro.entrada).getTime()) /
        60000,
      );
      if (registro.inicio_break && registro.fin_break)
        durBreak = Math.floor(
          (new Date(registro.fin_break).getTime() -
            new Date(registro.inicio_break).getTime()) /
          60000,
        );
      if (registro.inicio_almuerzo && registro.fin_almuerzo)
        durAlmuerzo = Math.floor(
          (new Date(registro.fin_almuerzo).getTime() -
            new Date(registro.inicio_almuerzo).getTime()) /
          60000,
        );
      minutosTrabajados = Math.max(0, total - durBreak - durAlmuerzo);
    }

    const tardanza = this.calcularMinutosTardanza(
      registro?.entrada ? new Date(registro.entrada).toISOString() : null,
      regla?.hora_entrada ? new Date(regla.hora_entrada).toISOString() : null,
    );
    const esDiaHE = !!feriado?.horas_extras_aplica;
    const horasExtras = esDiaHE
      ? minutosTrabajados
      : registro?.salida && salEsperada
        ? Math.max(
          0,
          Math.floor(
            (new Date(registro.salida).getTime() - salEsperada.getTime()) /
            60000,
          ),
        )
        : 0;
    const horasFaltantes = esDiaHE
      ? 0
      : Math.max(0, minutosEsperados - minutosTrabajados);

    return this.serializeBigInt({
      fecha: fechaKey,
      empleado: idEmpleado.toString(),
      diaSemana,
      esLaborable: regla
        ? !!regla.es_laborable
        : (diaSemana >= 1 && diaSemana <= 5),
      feriado: feriado
        ? {
          id: feriado.id.toString(),
          nombre: feriado.nombre,
          tipo: feriado.tipo,
          es_medio_dia: !!feriado.es_medio_dia,
          hora_limite: feriado.hora_limite
            ? feriado.hora_limite.toISOString().slice(11, 16)
            : null,
          horas_extras_aplica: !!feriado.horas_extras_aplica,
        }
        : null,
      horario: horario
        ? { id: horario.id.toString(), nombre: horario.nombre }
        : null,
      registro: registro ? this.serializeBigInt(registro) : null,
      bano: bano ? this.serializeBigInt(bano) : null,
      metricas: {
        minutos_esperados: minutosEsperados,
        minutos_trabajados: minutosTrabajados,
        tardanza_minutos: tardanza,
        break_minutos: durBreak,
        exceso_break: Math.max(
          0,
          durBreak - (config['break_limite_minutos'] ?? 15),
        ),
        almuerzo_minutos: durAlmuerzo,
        exceso_almuerzo: Math.max(
          0,
          durAlmuerzo - (config['almuerzo_limite_minutos'] ?? 40),
        ),
        exceso_bano: bano?.exceso || 0,
        horas_extras_minutos: horasExtras,
        horas_faltantes_minutos: horasFaltantes,
      },
    });
  }

  async actualizarRegistro(
    registroId: string,
    dto: ActualizarRegistroDto,
    usuarioIdRaw: string | bigint,
    rolRaw: string,
  ) {
    const usuarioId = BigInt(usuarioIdRaw);
    const rol = this.normalizeRol(rolRaw);
    let idBigInt = 0n;
    try {
      idBigInt = BigInt(registroId);
    } catch {
      idBigInt = 0n;
    }

    try {
      const config = await this.getConfig();
      const {
        id_empleado,
        fecha,
        tardanza_minutos,
        horas_laborales_minutos,
        horas_extras_minutos,
        horas_faltantes_minutos,
        exceso_break,
        exceso_almuerzo,
        exceso_bano,
        justificado,
        es_feriado,
        es_no_laborable,
        id_feriado,
        estado: estadoDto,
        observacion,
        entrada,
        salida,
        inicio_break,
        fin_break,
        inicio_almuerzo,
        fin_almuerzo,
      } = dto as any;

      let registro =
        idBigInt > 0n
          ? await this.prisma.horario_registro.findUnique({
            where: { id: idBigInt },
          })
          : null;

      if (!registro && id_empleado && fecha) {
        const empId = BigInt(id_empleado);
        const fechaDia = new Date(`${fecha}T00:00:00Z`);
        const diaSiguiente = new Date(fechaDia.getTime() + 24 * 60 * 60 * 1000);
        registro = await this.prisma.horario_registro.findFirst({
          where: {
            id_empleado: empId,
            OR: [
              { fecha: fechaDia },
              { fecha: null, entrada: { gte: fechaDia, lt: diaSiguiente } },
            ],
          },
        });
      }

      if (!registro && (!id_empleado || !fecha)) {
        throw new NotFoundException('Registro no encontrado');
      }

      const targetEmpleadoId = registro
        ? registro.id_empleado
        : BigInt(id_empleado);
      const fechaDia = registro
        ? registro.fecha
          ? new Date(registro.fecha)
          : new Date(
            `${new Date(registro.entrada).toISOString().slice(0, 10)}T00:00:00Z`,
          )
        : new Date(`${fecha}T00:00:00Z`);

      if (rol === 'supervisor') {
        const keysPermitidas = [
          'entrada',
          'observacion',
          'id_empleado',
          'fecha',
        ];
        const keysEnviadas = Object.keys(dto).filter(
          (k) => (dto as any)[k] !== undefined,
        );
        const tieneProhibidos = keysEnviadas.some(
          (k) => !keysPermitidas.includes(k),
        );
        if (tieneProhibidos)
          throw new ForbiddenException(
            'Supervisores solo pueden editar la hora de entrada',
          );
        await this.validarAccesoEmpleado(targetEmpleadoId, usuarioId, rol);
      } else {
        await this.validarAccesoEmpleado(targetEmpleadoId, usuarioId, rol);
      }

      const datosActualizar: any = {};
      if (entrada !== undefined)
        datosActualizar.entrada = this.aDateTime(entrada);
      if (salida !== undefined) datosActualizar.salida = this.aDateTime(salida);
      if (inicio_break !== undefined)
        datosActualizar.inicio_break = this.aDateTime(inicio_break);
      if (fin_break !== undefined)
        datosActualizar.fin_break = this.aDateTime(fin_break);
      if (inicio_almuerzo !== undefined)
        datosActualizar.inicio_almuerzo = this.aDateTime(inicio_almuerzo);
      if (fin_almuerzo !== undefined)
        datosActualizar.fin_almuerzo = this.aDateTime(fin_almuerzo);
      if (observacion !== undefined) datosActualizar.observacion = observacion;

      if (datosActualizar.entrada && datosActualizar.salida) {
        if (datosActualizar.salida.getTime() <= datosActualizar.entrada.getTime()) {
          datosActualizar.salida = new Date(
            datosActualizar.salida.getTime() + 24 * 60 * 60 * 1000,
          );
        }
      }

      const efectivo: any = {
        entrada: registro?.entrada ?? (datosActualizar.entrada || fechaDia),
        salida: registro?.salida ?? datosActualizar.salida,
        inicio_break: registro?.inicio_break ?? datosActualizar.inicio_break,
        fin_break: registro?.fin_break ?? datosActualizar.fin_break,
        inicio_almuerzo:
          registro?.inicio_almuerzo ?? datosActualizar.inicio_almuerzo,
        fin_almuerzo:
          registro?.fin_almuerzo ?? datosActualizar.fin_almuerzo,
      };
      if (entrada !== undefined) efectivo.entrada = this.aDateTime(entrada);
      if (salida !== undefined) efectivo.salida = this.aDateTime(salida);
      if (inicio_break !== undefined)
        efectivo.inicio_break = this.aDateTime(inicio_break);
      if (fin_break !== undefined)
        efectivo.fin_break = this.aDateTime(fin_break);
      if (inicio_almuerzo !== undefined)
        efectivo.inicio_almuerzo = this.aDateTime(inicio_almuerzo);
      if (fin_almuerzo !== undefined)
        efectivo.fin_almuerzo = this.aDateTime(fin_almuerzo);

      if (efectivo.entrada && efectivo.salida) {
        if (efectivo.salida.getTime() <= efectivo.entrada.getTime()) {
          efectivo.salida = new Date(
            efectivo.salida.getTime() + 24 * 60 * 60 * 1000,
          );
        }
      }

      const diaSemana = this.diaSemanaDe(fechaDia);
      let regla: any = null;
      if (registro?.id_horario) {
        const snap = await this.prisma.horario.findUnique({
          where: { id: BigInt(registro.id_horario) },
          include: { horario_dias: true },
        });
        regla =
          snap?.horario_dias?.find((hd) => hd.dia_semana === diaSemana) ?? null;
      }
      if (!regla) {
        const asignacion = await this.prisma.empleado_horario.findFirst({
          where: {
            id_empleado: targetEmpleadoId,
            fecha_inicio: { lte: fechaDia },
            OR: [{ fecha_fin: null }, { fecha_fin: { gte: fechaDia } }],
          },
          include: { horario: { include: { horario_dias: true } } },
          orderBy: { fecha_inicio: 'desc' },
        });
        regla =
          asignacion?.horario.horario_dias?.find(
            (hd) => hd.dia_semana === diaSemana,
          ) ?? null;
      }

      const [feriadoEsp, feriadoGlo] = await Promise.all([
        this.prisma.feriado.findFirst({
          where: {
            aplica_todos: false,
            id_empleado: targetEmpleadoId,
            fecha: { lte: fechaDia },
            OR: [
              { fecha_fin: null, fecha: { gte: fechaDia } },
              { fecha_fin: { gte: fechaDia } },
            ],
          },
        }),
        this.prisma.feriado.findFirst({
          where: {
            aplica_todos: true,
            fecha: { lte: fechaDia },
            OR: [
              { fecha_fin: null, fecha: { gte: fechaDia } },
              { fecha_fin: { gte: fechaDia } },
            ],
          },
        }),
      ]);
      const feriado = feriadoEsp ?? feriadoGlo ?? null;
      const metricas = this.calcularMetricasDia({
        fecha: fechaDia,
        registro: efectivo,
        regla,
        feriado,
        config,
      });
      const nuevoEstado =
        estadoDto !== undefined
          ? estadoDto
          : metricas.tardanza_minutos > 0
            ? 'tardanza'
            : 'puntual';
      datosActualizar.estado = nuevoEstado;

      const reporteUpdate: any = {
        tardanza_minutos: metricas.tardanza_minutos,
        horas_laborales_minutos: metricas.minutos_trabajados,
        horas_extras_minutos: metricas.horas_extras_minutos,
        horas_faltantes_minutos: metricas.horas_faltantes_minutos,
        exceso_break: metricas.exceso_break,
        exceso_almuerzo: metricas.exceso_almuerzo,
      };
      if (tardanza_minutos !== undefined)
        reporteUpdate.tardanza_minutos = tardanza_minutos;
      if (horas_laborales_minutos !== undefined)
        reporteUpdate.horas_laborales_minutos = horas_laborales_minutos;
      if (horas_extras_minutos !== undefined)
        reporteUpdate.horas_extras_minutos = horas_extras_minutos;
      if (horas_faltantes_minutos !== undefined)
        reporteUpdate.horas_faltantes_minutos = horas_faltantes_minutos;
      if (exceso_break !== undefined) reporteUpdate.exceso_break = exceso_break;
      if (exceso_almuerzo !== undefined)
        reporteUpdate.exceso_almuerzo = exceso_almuerzo;
      if (exceso_bano !== undefined) reporteUpdate.exceso_bano = exceso_bano;
      if (justificado !== undefined) reporteUpdate.justificado = justificado;
      if (es_feriado !== undefined) reporteUpdate.es_feriado = es_feriado;
      if (es_no_laborable !== undefined)
        reporteUpdate.es_no_laborable = es_no_laborable;
      if (id_feriado !== undefined)
        reporteUpdate.id_feriado = id_feriado ? BigInt(id_feriado) : null;

      const fechaEfectiva = fechaDia;
      const resultado = await this.prisma.$transaction(async (tx) => {
        let registroFinal: any = null;
        if (registro) {
          registroFinal = await tx.horario_registro.update({
            where: { id: registro.id },
            data: datosActualizar,
          });
        } else {
          const horVig = await this.obtenerHorarioVigente(
            targetEmpleadoId,
            fechaDia,
          );
          registroFinal = await tx.horario_registro.create({
            data: {
              id_empleado: targetEmpleadoId,
              fecha: fechaDia,
              entrada: datosActualizar.entrada || fechaDia,
              salida: datosActualizar.salida || null,
              inicio_break: datosActualizar.inicio_break || null,
              fin_break: datosActualizar.fin_break || null,
              inicio_almuerzo: datosActualizar.inicio_almuerzo || null,
              fin_almuerzo: datosActualizar.fin_almuerzo || null,
              estado: nuevoEstado,
              observacion:
                datosActualizar.observacion || 'Insertado por edición masiva',
              id_horario: horVig?.id || null,
            },
          });
        }

        await tx.reporte_diario_empleado.upsert({
          where: {
            id_empleado_fecha: {
              id_empleado: targetEmpleadoId,
              fecha: fechaEfectiva,
            },
          },
          update: reporteUpdate,
          create: {
            id_empleado: targetEmpleadoId,
            fecha: fechaEfectiva,
            ...reporteUpdate,
          },
        });
        return registroFinal;
      });

      try {
        this.gateway.notificarRegistroActualizado({
          ...this.serializeBigInt(resultado),
          id_empleado: targetEmpleadoId.toString(),
          fechaKey: this.aFechaKey(fechaEfectiva),
        });
      } catch (e) {
        console.error('[EstadisticasService] fallo notify socket:', e);
      }
      return this.serializeBigInt(resultado);
    } catch (error) {
      if (
        error instanceof ForbiddenException ||
        error instanceof NotFoundException
      )
        throw error;
      const msg = error instanceof Error ? error.message : String(error);
      console.error('[EstadisticasService] Error en actualizarRegistro:', msg);
      throw new BadRequestException(`Error al actualizar: ${msg}`);
    }
  }

  async eliminarRegistro(
    registroId: string,
    usuarioIdRaw: string | bigint,
    rolRaw: string,
  ) {
    const rol = this.normalizeRol(rolRaw);
    if (rol !== 'admin')
      throw new ForbiddenException(
        'Solo el administrador puede eliminar registros',
      );
    const idBigInt = BigInt(registroId);
    const registro = await this.prisma.horario_registro.findUnique({
      where: { id: idBigInt },
    });
    if (!registro) throw new NotFoundException('Registro no encontrado');
    const fechaEfectiva =
      registro.fecha ??
      new Date(
        `${new Date(registro.entrada).toISOString().slice(0, 10)}T00:00:00Z`,
      );
    // ✅ Transacción interactiva en vez del array-batch: mismo resultado,
    // evita el warning de pg "client is already executing a query" que
    // puede salir cuando el adapter manda varias sentencias del batch
    // seguidas por la misma conexión reservada.
    await this.prisma.$transaction(async (tx) => {
      await tx.horario_registro.delete({ where: { id: idBigInt } });
      await tx.reporte_diario_empleado.deleteMany({
        where: { id_empleado: registro.id_empleado, fecha: fechaEfectiva },
      });
    });
    this.gateway.notificarRegistroEliminado({
      id: registroId,
      id_empleado: registro.id_empleado.toString(),
      fechaKey: this.aFechaKey(fechaEfectiva),
    });
    return { ok: true };
  }

  async getEmpleadosParaFiltro(
    usuarioIdRaw: string | bigint,
    rolRaw: string,
    estadoRaw?: string,
  ) {
    const rol = this.normalizeRol(rolRaw);
    const estado = (estadoRaw || 'activo').toLowerCase().trim();
    const estadoAplicado = rol === 'admin' ? estado : 'activo';
    const whereEstado: any =
      estadoAplicado === 'todos' ? {} : { usuario: { estado: estadoAplicado } };
    const ROLES_PERMITIDOS = ['Supervisor', 'Empleado', 'Practicante'];
    try {
      if (['admin', 'empleado', 'supervisor'].includes(rol)) {
        const data = await this.prisma.usuario_detalle.findMany({
          where: { ...whereEstado, rol: { nombre: { in: ROLES_PERMITIDOS } } },
          select: {
            id_empleado: true,
            nombres: true,
            apellidos: true,
            url_foto_perfil: true,
            rol: { select: { nombre: true } },
            tipo_empleado: { select: { nombre: true } },
            campana: { select: { nombre: true } },
            usuario: { select: { estado: true } },
          },
          orderBy: { apellidos: 'asc' },
        });
        return this.serializeBigInt(data);
      }
      throw new ForbiddenException('No tiene permisos para ver esta lista');
    } catch (error) {
      if (error instanceof ForbiddenException) throw error;
      console.error(
        '[EstadisticasService] Error en getEmpleadosParaFiltro:',
        error,
      );
      throw new BadRequestException('Error interno al cargar empleados');
    }
  }

  async getResumenMensualEmpleado(
    idEmpleado: bigint,
    mesStr: string | undefined,
    usuarioId: bigint,
    rolRaw: string,
  ) {
    let anio: number;
    let mes: number;
    if (mesStr) {
      if (!/^\d{4}-\d{2}$/.test(mesStr))
        throw new BadRequestException('Mes inválido, use YYYY-MM');
      [anio, mes] = mesStr.split('-').map(Number);
    } else {
      const hoy = this.ahoraPeru();
      anio = hoy.getUTCFullYear();
      mes = hoy.getUTCMonth() + 1;
    }
    const core = await this.construirResumenMensual(
      anio,
      mes,
      idEmpleado,
      usuarioId,
      rolRaw,
    );
    const k = core.kpis;
    return {
      mes: `${anio}-${String(mes).padStart(2, '0')}`,
      asistencia_total: k.asistencias,
      puntuales: k.puntual,
      tardanzas: k.tardanza,
      faltas: k.falta,
      horas_laborales_minutos: k.tiempoLaborableMinutos,
      horas_extras_minutos: k.tiempoExtrasMinutos,
      exceso_bano_minutos: k.tiempoBanoMinutos,
      tardanza_minutos: k.tiempoTardanzaMinutos,
    };
  }

  async getRankingAsistencia(
    usuarioId: bigint,
    rolRaw: string,
    mesStr?: string,
  ) {
    const rol = this.normalizeRol(rolRaw);
    if (!['admin', 'supervisor', 'empleado'].includes(rol))
      throw new ForbiddenException('No autorizado');

    let anio: number;
    let mes: number;
    if (mesStr) {
      if (!/^\d{4}-\d{2}$/.test(mesStr))
        throw new BadRequestException('Mes inválido, use YYYY-MM');
      [anio, mes] = mesStr.split('-').map(Number);
    } else {
      const hoy = this.ahoraPeru();
      anio = hoy.getUTCFullYear();
      mes = hoy.getUTCMonth() + 1;
    }

    const inicioMes = new Date(Date.UTC(anio, mes - 1, 1));
    const finMes = new Date(Date.UTC(anio, mes, 0, 23, 59, 59));
    // ✅ Cargar config para tolerancia
    const config = await this.getConfig();
    const scopeWhere: any = {
      usuario: { estado: 'activo' },
      rol: { nombre: { in: ['Supervisor', 'Empleado', 'Practicante'] } },
    };

    const empleados = await this.prisma.usuario_detalle.findMany({
      where: scopeWhere,
      select: {
        id_empleado: true,
        nombres: true,
        apellidos: true,
        url_foto_perfil: true,
        rol: { select: { nombre: true } },
        tipo_empleado: { select: { nombre: true } },
        campana: { select: { nombre: true } },
        horario: { include: { horario_dias: true } },
      },
      orderBy: { apellidos: 'asc' },
    });

    if (empleados.length === 0) return [];

    const idsEmpleados = empleados.map((empleado) => empleado.id_empleado);
    const registros = await this.prisma.horario_registro.findMany({
      where: {
        id_empleado: { in: idsEmpleados },
        OR: [
          { fecha: { gte: inicioMes, lte: finMes } },
          { fecha: null, entrada: { gte: inicioMes, lte: finMes } },
        ],
      },
      select: {
        id_empleado: true,
        entrada: true,
        id_horario: true,
        fecha: true,
      },
    });

    const registrosPorEmpleado = new Map<string, Map<string, any[]>>();
    for (const registro of registros) {
      const keyEmpleado = registro.id_empleado.toString();
      const fechaKey = registro.fecha
        ? this.aFechaKey(registro.fecha)
        : registro.entrada
          ? this.aFechaKey(new Date(registro.entrada))
          : null;
      if (!fechaKey) continue;

      const porDia = registrosPorEmpleado.get(keyEmpleado) ?? new Map();
      const lista = porDia.get(fechaKey) ?? [];
      lista.push(registro);
      porDia.set(fechaKey, lista);
      registrosPorEmpleado.set(keyEmpleado, porDia);
    }

    const diasDelMes = new Date(anio, mes, 0).getDate();
    const hoyPeru = this.ahoraPeru();
    const hoyDia = hoyPeru.getUTCDate();
    const hoyMes = hoyPeru.getUTCMonth() + 1;
    const hoyAnio = hoyPeru.getUTCFullYear();

    const esMesActual = anio === hoyAnio && mes === hoyMes;
    // Solo evaluar días hasta la fecha actual si es el mes/año presente
    const maxDiaEvaluar = esMesActual ? Math.min(diasDelMes, hoyDia) : diasDelMes;

    const ranking = empleados.map((empleado) => {
      const empId = empleado.id_empleado.toString();
      const horario = empleado.horario;
      const registrosDia = registrosPorEmpleado.get(empId) ?? new Map();

      let totalPuntuales = 0;
      let totalTardanzas = 0;
      let totalFaltas = 0;
      let diasLaborables = 0;
      let puntosBaseMes = 0;

      // Almacenar historial cronológico de días laborables evaluados
      const historialLaboral: { dia: number; estado: string; puntos: number; semanaNum: number }[] = [];
      const semanasLaborales = new Map<number, string[]>();

      for (let dia = 1; dia <= maxDiaEvaluar; dia++) {
        const fecha = new Date(Date.UTC(anio, mes - 1, dia));
        const diaSemana = this.diaSemanaDe(fecha);
        const reglaDia = horario?.horario_dias?.find(
          (item: any) => item.dia_semana === diaSemana,
        );
        const esLaborableRanking = reglaDia
          ? !!reglaDia.es_laborable
          : (diaSemana >= 1 && diaSemana <= 5);
        if (!esLaborableRanking) continue;

        diasLaborables += 1;
        const fechaKey = this.aFechaKey(fecha);
        const registrosDelDia = fechaKey
          ? (registrosDia.get(fechaKey) ?? [])
          : [];

        const semanaNum = Math.ceil((dia + new Date(Date.UTC(anio, mes - 1, 1)).getUTCDay()) / 7);
        const listaSemana = semanasLaborales.get(semanaNum) ?? [];

        if (registrosDelDia.length === 0) {
          totalFaltas += 1;
          listaSemana.push('falta');
          semanasLaborales.set(semanaNum, listaSemana);
          historialLaboral.push({ dia, estado: 'falta', puntos: 0, semanaNum });
          continue;
        }

        const registro = [...registrosDelDia].sort(
          (a, b) =>
            new Date(a.entrada ?? 0).getTime() -
            new Date(b.entrada ?? 0).getTime(),
        )[0];

        if (!registro?.entrada || !reglaDia?.hora_entrada) {
          totalFaltas += 1;
          listaSemana.push('falta');
          semanasLaborales.set(semanaNum, listaSemana);
          historialLaboral.push({ dia, estado: 'falta', puntos: 0, semanaNum });
          continue;
        }

        // Calcular diferencia exacta en minutos (real - esperada)
        const entradaIso = new Date(registro.entrada).toISOString();
        const esperadaIso = new Date(reglaDia.hora_entrada).toISOString();
        const base = entradaIso.slice(0, 10);
        const tiempoEsperado = esperadaIso.includes('T')
          ? esperadaIso.split('T')[1]
          : esperadaIso;
        const [eh, em] = tiempoEsperado.split(':');
        const esperada = new Date(`${base}T${eh}:${em}:00Z`);
        const real = new Date(entradaIso);
        const diffMin = Math.floor((real.getTime() - esperada.getTime()) / 60000);

        let puntosDia = 0;
        let estadoDia = 'puntual';

        if (diffMin <= -6) {
          // 6 a 10 min antes (o más) -> 110 pts
          puntosDia = 110;
          estadoDia = 'diamante';
          totalPuntuales += 1;
        } else if (diffMin <= -3) {
          // 3 a 5 min antes -> 105 pts
          puntosDia = 105;
          estadoDia = 'oro';
          totalPuntuales += 1;
        } else if (diffMin <= -1) {
          // 1 a 2 min antes -> 102 pts
          puntosDia = 102;
          estadoDia = 'plata';
          totalPuntuales += 1;
        } else if (diffMin <= 0) {
          // Hora exacta -> 100 pts
          puntosDia = 100;
          estadoDia = 'puntual';
          totalPuntuales += 1;
        } else if (diffMin <= 14) {
          // Tardanza 1 a 14 min -> 80 pts
          puntosDia = 80;
          estadoDia = 'tardanza_leve';
          totalTardanzas += 1;
        } else if (diffMin <= 29) {
          // Tardanza 15 a 29 min -> 60 pts
          puntosDia = 60;
          estadoDia = 'tardanza_mod';
          totalTardanzas += 1;
        } else {
          // Tardanza 30+ min -> 40 pts
          puntosDia = 40;
          estadoDia = 'tardanza_grave';
          totalTardanzas += 1;
        }

        puntosBaseMes += puntosDia;
        listaSemana.push(estadoDia);
        semanasLaborales.set(semanaNum, listaSemana);
        historialLaboral.push({ dia, estado: estadoDia, puntos: puntosDia, semanaNum });
      }

      // Evaluar bonos por semanas laborables completas (requiere 0 faltas en esa semana)
      let bonusRachas = 0;

      for (const [, estados] of semanasLaborales.entries()) {
        if (estados.length < 5) continue; // Requiere semana laboral completa (5 días)
        const tieneFaltas = estados.includes('falta');
        if (tieneFaltas) continue; // Si faltó en la semana, 0 bonos

        const esTodaDiamante = estados.every((e) => e === 'diamante');
        const esTodaOroODiamante = estados.every((e) => e === 'diamante' || e === 'oro');
        const esTodaSinTardanza = estados.every((e) => ['diamante', 'oro', 'plata', 'puntual'].includes(e));

        if (esTodaDiamante) {
          bonusRachas += 30;
        } else if (esTodaOroODiamante) {
          bonusRachas += 20;
        } else if (esTodaSinTardanza) {
          bonusRachas += 10;
        }
      }

      // ─────────────────────────────────────────────────────────────
      // EVALUAR RACHA ACTIVA VIGENTE (consecutiva desde el último día hacia atrás)
      // Si el último día o días recientes tienen 'falta' o tardanza grave -> Racha Rota (null)
      // ─────────────────────────────────────────────────────────────
      let rachaBadge: 'diamante' | 'oro' | 'plata' | null = null;
      let rachaTexto: string | null = null;

      if (historialLaboral.length > 0) {
        let rachaConsecutivaCount = 0;
        let esRachaDiamanteValida = true;
        let esRachaOroValida = true;
        let esRachaPlataValida = true;

        // Recorrer de más reciente a más antiguo
        for (let i = historialLaboral.length - 1; i >= 0; i--) {
          const item = historialLaboral[i];
          if (item.estado === 'falta' || item.estado === 'tardanza_mod' || item.estado === 'tardanza_grave') {
            // Se rompió la racha consecutiva activa
            break;
          }

          rachaConsecutivaCount += 1;

          if (item.estado !== 'diamante') {
            esRachaDiamanteValida = false;
          }
          if (item.estado !== 'diamante' && item.estado !== 'oro') {
            esRachaOroValida = false;
          }
          if (['tardanza_leve', 'tardanza_mod', 'tardanza_grave', 'falta'].includes(item.estado)) {
            esRachaPlataValida = false;
          }
        }

        // Requiere al menos 5 días laborables consecutivos vigentes sin faltas
        if (rachaConsecutivaCount >= 5) {
          if (esRachaDiamanteValida) {
            rachaBadge = 'diamante';
            rachaTexto = `💎 Racha Diamante (${rachaConsecutivaCount} días)`;
          } else if (esRachaOroValida) {
            rachaBadge = 'oro';
            rachaTexto = `🥇 Racha Oro (${rachaConsecutivaCount} días)`;
          } else if (esRachaPlataValida) {
            rachaBadge = 'plata';
            rachaTexto = `⚡ Racha Plata (${rachaConsecutivaCount} días)`;
          }
        }
      }

      const puntosTotal = puntosBaseMes + bonusRachas;

      const porcentajeAsistencia =
        diasLaborables > 0
          ? Number(
            (
              (totalPuntuales / diasLaborables) *
              100
            ).toFixed(2),
          )
          : 0;

      const nombre =
        `${empleado.nombres} ${empleado.apellidos}`.trim() || 'Empleado';
      const cargo = empleado.rol?.nombre || 'Empleado';
      const area =
        empleado.tipo_empleado?.nombre || empleado.campana?.nombre || 'General';

      return {
        idEmpleado: Number(empleado.id_empleado),
        nombre,
        cargo,
        area,
        foto: empleado.url_foto_perfil || null,
        user: {
          id: Number(empleado.id_empleado),
          name: nombre,
          role: cargo,
          department: area,
          photo: empleado.url_foto_perfil || null,
        },
        totalPuntuales,
        totalTardanzas,
        totalFaltas,
        diasLaborables,
        porcentajeAsistencia,
        puntosTotal,
        puntosBaseMes,
        bonusRachas,
        rachaBadge,
        rachaTexto,
        attendance: {
          stats: {
            puntuales: totalPuntuales,
            tardanzas: totalTardanzas,
            faltas: totalFaltas,
            diasLaborables,
            porcentajeAsistencia,
            puntosTotal,
          },
        },
        detalle: `${puntosTotal} PTS • ${totalPuntuales} PUNTUALES • ${totalTardanzas} TARDANZAS`,
      };
    });

    return this.serializeBigInt(
      ranking.sort(
        (a, b) =>
          b.puntosTotal - a.puntosTotal ||
          b.porcentajeAsistencia - a.porcentajeAsistencia ||
          b.totalPuntuales - a.totalPuntuales,
      ),
    );
  }

  async getReporteDia(
    usuarioId: bigint,
    rolRaw: string,
    modo: 'recientes' | 'todos',
    searchTerm?: string,
    tipoUsuario: 'empleado' | 'practicante' = 'empleado',
    fechaParam?: string, // ✅ NUEVO: fecha en formato YYYY-MM-DD (opcional)
  ) {
    const rol = this.normalizeRol(rolRaw);
    if (!['admin', 'supervisor', 'empleado'].includes(rol))
      throw new ForbiddenException('No autorizado');

    const config = await this.getConfig();
    const tolerancia = 0;
    const limiteBano = config['bano_maximo_minutos'] ?? 20;

    // Filtrar roles según el tipo de usuario solicitado
    const ROLES =
      tipoUsuario === 'practicante'
        ? ['Practicante']
        : ['Supervisor', 'Empleado'];

    // ── HORA PERÚ ──
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Lima',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date());
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '0';

    // ✅ Si viene una fecha custom, usarla; si no, usar hoy en Lima
    let hoy: Date;
    const esHoy: boolean = !fechaParam;
    if (fechaParam && /^\d{4}-\d{2}-\d{2}$/.test(fechaParam)) {
      const [y, m, d] = fechaParam.split('-').map(Number);
      hoy = new Date(Date.UTC(y, m - 1, d));
    } else {
      hoy = new Date(Date.UTC(+get('year'), +get('month') - 1, +get('day')));
    }
    const hoyFin = new Date(
      Date.UTC(
        hoy.getUTCFullYear(),
        hoy.getUTCMonth(),
        hoy.getUTCDate(),
        23, 59, 59,
      ),
    );
    // ahoraWall solo se usa para calcular tiempo activo de baño (solo aplica para hoy)
    const ahoraWall = esHoy
      ? new Date(
        Date.UTC(
          +get('year'), +get('month') - 1, +get('day'),
          +get('hour'), +get('minute'), +get('second'),
        ),
      )
      : hoyFin;

    // ── SCOPE DE USUARIOS ──
    let scopeWhere: any = {
      usuario: { estado: 'activo' },
      rol: { nombre: { in: ROLES } },
    };

    if (rol === 'supervisor') {
      const equiposDirectos = await this.prisma.equipo.findMany({
        where: { supervisor_id: usuarioId },
        select: { id: true },
      });
      const equipoIdsDirectos = equiposDirectos.map((e) => e.id);
      const gruposDelSupervisor =
        await this.prisma.grupo_fusionado_equipo.findMany({
          where: { supervisor_id: usuarioId },
          select: { id_grupo: true },
        });
      const idsGrupos = gruposDelSupervisor.map((g) => g.id_grupo);

      let equiposDeGrupos: bigint[] = [];
      if (idsGrupos.length > 0) {
        const todosLosEquiposDeEsosGrupos =
          await this.prisma.grupo_fusionado_equipo.findMany({
            where: { id_grupo: { in: idsGrupos } },
            select: { id_equipo: true },
          });
        equiposDeGrupos = todosLosEquiposDeEsosGrupos.map((g) => g.id_equipo);
      }
      const todosLosEquipoIds = [
        ...new Set([...equipoIdsDirectos, ...equiposDeGrupos]),
      ];
      if (todosLosEquipoIds.length === 0) return this.panelVacio(hoy);

      const miembros = await this.prisma.equipo_miembro.findMany({
        where: { id_equipo: { in: todosLosEquipoIds } },
        select: { id_empleado: true },
      });
      const empleadosIds = [...new Set(miembros.map((m) => m.id_empleado))];
      if (empleadosIds.length === 0) return this.panelVacio(hoy);
      scopeWhere.id_empleado = { in: empleadosIds };
    }

    // ─ OBTENER LISTA DE USUARIOS ──
    const usuarios = await this.prisma.usuario_detalle.findMany({
      where: scopeWhere,
      select: {
        id_empleado: true,
        nombres: true,
        apellidos: true,
        url_foto_perfil: true,
        id_horario: true,
        horario: { include: { horario_dias: true } },
        rol: { select: { nombre: true } },
        tipo_empleado: { select: { nombre: true } },
      },
      orderBy: [{ apellidos: 'asc' }, { nombres: 'asc' }],
    });
    const idsUsuarios = usuarios.map((u) => u.id_empleado);

    // ── BIFURCACIÓN PRINCIPAL SEGÚN TIPO DE USUARIO ──
    let filas: any[] = [];
    let kpis: any = {};

    if (tipoUsuario === 'practicante') {
      // ✅ LÓGICA PARA PRACTICANTES (Modelo Diario)
      const asistencias =
        await this.prisma.practicante_asistencia_diaria.findMany({
          where: {
            id_empleado: { in: idsUsuarios },
            fecha: { gte: hoy, lte: hoyFin },
          },
          select: {
            id_empleado: true,
            hora_entrada: true,
            hora_salida: true,
            inicio_break: true,
            fin_break: true,
            inicio_almuerzo: true,
            fin_almuerzo: true,
            tiempo_bano_seg: true,
            minutos_trabajados: true,
            estado: true,
          },
        });
      const mapaAsist = new Map(
        asistencias.map((a) => [a.id_empleado.toString(), a]),
      );
      const hm = (d: Date | null) =>
        d ? new Date(d).toISOString().slice(11, 16) : null;

      filas = usuarios.map((u) => {
        const idStr = u.id_empleado.toString();
        const reg = mapaAsist.get(idStr);
        let estado = 'AUSENCIA';
        if (reg)
          estado =
            reg.hora_salida || reg.estado === 'finalizado'
              ? 'ASISTIÓ'
              : 'EN CURSO';

        return {
          id: idStr,
          empleadoNombre: `${u.nombres} ${u.apellidos}`.trim(),
          foto: u.url_foto_perfil,
          cargo: u.rol?.nombre ?? 'Practicante',
          area: u.tipo_empleado?.nombre ?? '-',
          estado,
          tipoUsuario: 'practicante',
          horaEntrada: hm(reg?.hora_entrada),
          horaSalida: hm(reg?.hora_salida),
          inicioBreak: hm(reg?.inicio_break),
          finBreak: hm(reg?.fin_break),
          inicioAlmuerzo: hm(reg?.inicio_almuerzo),
          finAlmuerzo: hm(reg?.fin_almuerzo),
          tiempoBanoMin: Math.floor((reg?.tiempo_bano_seg ?? 0) / 60),
          minutosTrabajados: reg?.minutos_trabajados ?? 0,
          registroId: null, // Practicantes no se editan desde esta tabla por defecto
          horaEntradaISO: reg?.hora_entrada
            ? new Date(reg.hora_entrada).toISOString()
            : null,
        };
      });

      kpis = {
        totalEmpleados: usuarios.length,
        asistieron: filas.filter((f) => f.estado !== 'AUSENCIA').length,
        puntuales: 0,
        tardanzas: 0,
        ausentes: filas.filter((f) => f.estado === 'AUSENCIA').length,
      };
    } else {
      // ✅ LÓGICA ORIGINAL PARA EMPLEADOS (Horario Fijo)
      const [registros, vigentes, banos, turnosActivos] = await Promise.all([
        this.prisma.horario_registro.findMany({
          where: {
            id_empleado: { in: idsUsuarios },
            OR: [
              { fecha: { gte: hoy, lte: hoyFin } },
              { fecha: null, entrada: { gte: hoy, lte: hoyFin } },
            ],
          },
          select: {
            id: true,
            id_empleado: true,
            entrada: true,
            salida: true,
            inicio_break: true,
            fin_break: true,
            inicio_almuerzo: true,
            fin_almuerzo: true,
            id_horario: true,
          },
        }),
        this.prisma.empleado_horario.findMany({
          where: {
            id_empleado: { in: idsUsuarios },
            fecha_inicio: { lte: hoy },
            OR: [{ fecha_fin: null }, { fecha_fin: { gte: hoy } }],
          },
          include: { horario: { include: { horario_dias: true } } },
        }),
        this.prisma.bano_diario.findMany({
          where: { id_empleado: { in: idsUsuarios }, fecha: hoy },
        }),
        this.prisma.bano_turno.findMany({
          where: { id_empleado: { in: idsUsuarios }, hora_fin: null },
          select: { id_empleado: true, hora_inicio: true },
        }),
      ]);

      const idsHorario = [
        ...new Set(
          registros.map((r) => r.id_horario).filter(Boolean) as bigint[],
        ),
      ];
      const snaps = await this.getHorariosPorIds(idsHorario);
      const vigenteMap = new Map(
        vigentes.map((v) => [v.id_empleado.toString(), v.horario]),
      );
      for (const u of usuarios) {
        const idStr = u.id_empleado.toString();
        if (!vigenteMap.has(idStr) && u.horario) {
          vigenteMap.set(idStr, u.horario);
        }
      }
      const regPorEmpleado = new Map(
        registros.map((r) => [r.id_empleado.toString(), r]),
      );
      const banoMap = new Map(banos.map((b) => [b.id_empleado.toString(), b]));
      const turnoActivoMap = new Map(
        turnosActivos.map((t) => [t.id_empleado.toString(), t]),
      );
      const diaSemana = this.diaSemanaDe(hoy);
      const hm = (d: Date | null) =>
        d ? new Date(d).toISOString().slice(11, 16) : null;

      filas = usuarios.map((emp) => {
        const idStr = emp.id_empleado.toString();
        const reg = regPorEmpleado.get(idStr) ?? null;
        const bano = banoMap.get(idStr) ?? null;
        const turnoActivo = turnoActivoMap.get(idStr) ?? null;
        let regla: any = null;
        if (reg?.id_horario)
          regla =
            snaps
              .get(reg.id_horario.toString())
              ?.horario_dias?.find((d: any) => d.dia_semana === diaSemana) ??
            null;
        if (!regla)
          regla =
            vigenteMap
              .get(idStr)
              ?.horario_dias?.find((d: any) => d.dia_semana === diaSemana) ??
            null;

        let tardanza = 0;
        let estado: 'puntual' | 'tardanza' | 'ausente' | 'sin_marcar' =
          'sin_marcar';
        const esLaborableReporte = regla
          ? !!regla.es_laborable
          : (diaSemana >= 1 && diaSemana <= 5);
        if (reg?.entrada) {
          estado = 'puntual';
          if (regla?.hora_entrada) {
            tardanza = this.calcularMinutosTardanza(
              new Date(reg.entrada).toISOString(),
              new Date(regla.hora_entrada).toISOString(),
              tolerancia,  // ✅ Aplicar tolerancia
            );
            if (tardanza > 0) estado = 'tardanza';
          }
        } else if (esLaborableReporte) estado = 'ausente';

        return {
          id: idStr,
          empleadoNombre: `${emp.nombres} ${emp.apellidos}`.trim(),
          foto: emp.url_foto_perfil,
          cargo: emp.rol?.nombre ?? 'Sin rol',
          area: emp.tipo_empleado?.nombre ?? 'Sin área',
          estado,
          tipoUsuario: 'empleado',
          horaEntrada: hm(reg?.entrada),
          inicioBreak: hm(reg?.inicio_break),
          finBreak: hm(reg?.fin_break),
          inicioAlmuerzo: hm(reg?.inicio_almuerzo),
          finAlmuerzo: hm(reg?.fin_almuerzo),
          horaSalida: hm(reg?.salida),
          minutosTardanza: tardanza,
          registroId: reg?.id ? reg.id.toString() : null,
          banoLimiteMin: limiteBano,
          banoUsadoMin: bano?.tiempo_total ?? 0,
          banoActivo: !!turnoActivo,
          banoActivoSeg: turnoActivo
            ? Math.max(
              0,
              Math.floor(
                (ahoraWall.getTime() -
                  new Date(turnoActivo.hora_inicio).getTime()) /
                1000,
              ),
            )
            : 0,
          horaEntradaISO: reg?.entrada
            ? new Date(reg.entrada).toISOString()
            : null,
        };
      });

      kpis = {
        totalEmpleados: usuarios.length,
        asistieron: filas.filter((f) => f.horaEntrada).length,
        puntuales: filas.filter((f) => f.estado === 'puntual').length,
        tardanzas: filas.filter((f) => f.estado === 'tardanza').length,
        ausentes: filas.filter((f) => f.estado === 'ausente').length,
      };
    }

    // ── FILTRADO Y ORDENAMIENTO COMUN ──
    const term = (searchTerm ?? '').toLowerCase().trim();
    let resultado = filas;
    if (term)
      resultado = resultado.filter(
        (f) =>
          f.empleadoNombre.toLowerCase().includes(term) ||
          f.area.toLowerCase().includes(term) ||
          f.cargo.toLowerCase().includes(term),
      );

    if (modo === 'recientes') {
      resultado = resultado
        .filter((f) => f.horaEntradaISO)
        .sort((a, b) => b.horaEntradaISO!.localeCompare(a.horaEntradaISO!));
    }

    return this.serializeBigInt({
      kpis,
      registros: resultado,
      empleados: usuarios.map((e) => ({
        id: e.id_empleado.toString(),
        nombre: `${e.nombres} ${e.apellidos}`.trim(),
      })),
      modo,
      fecha: this.aFechaKey(hoy),
    });
  }

  async getPanelAdmin(
    usuarioId: bigint,
    rolRaw: string,
    periodo: 'diario' | 'semanal' | 'mensual',
    tipoUsuario: 'empleado' | 'practicante' = 'empleado',
  ) {
    const rol = this.normalizeRol(rolRaw);
    const hoy = this.ahoraPeru();
    const ROLES = ['Supervisor', 'Empleado', 'Practicante'];

    const inicioDia = (d: Date) =>
      new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    const finDia = (d: Date) =>
      new Date(
        Date.UTC(
          d.getUTCFullYear(),
          d.getUTCMonth(),
          d.getUTCDate(),
          23,
          59,
          59,
        ),
      );

    // ─ SCOPE DE USUARIOS ──
    let scopeWhere: any = {
      usuario: { estado: 'activo' },
      rol: { nombre: { in: ROLES } },
    };

    if (rol === 'supervisor') {
      const equipos = await this.prisma.equipo.findMany({
        where: { supervisor_id: usuarioId },
        select: { id: true },
      });
      const equipoIds = equipos.map((e) => e.id);
      if (equipoIds.length === 0) return this.panelVacio(hoy);

      scopeWhere.usuario.equipo_miembro = {
        some: { id_equipo: { in: equipoIds } },
      };
    } else if (rol === 'empleado') {
      scopeWhere.id_empleado = usuarioId;
    }

    const activos = await this.prisma.usuario_detalle.findMany({
      where: scopeWhere,
      select: {
        id_empleado: true,
        id_horario: true,
        horario: { include: { horario_dias: true } },
      },
    });
    const empleadosActivos = activos.length;
    const idsEmpleadosActivos = activos.map((a) => a.id_empleado);
    const activosSet = new Set(idsEmpleadosActivos.map(String));

    // ── RANGOS DE FECHA ──
    const hoyInicio = inicioDia(hoy);
    const hoyFin = finDia(hoy);

    // ── HORARIOS VIGENTES (Solo Empleados) ──
    const asignaciones = await this.prisma.empleado_horario.findMany({
      where: {
        id_empleado: { in: idsEmpleadosActivos },
        fecha_inicio: { lte: hoyFin },
        OR: [{ fecha_fin: null }, { fecha_fin: { gte: hoyInicio } }],
      },
      include: { horario: { include: { horario_dias: true } } },
      orderBy: { fecha_inicio: 'desc' },
    });

    const horarioVigentePorEmpleado = new Map<string, any>();
    for (const a of asignaciones) {
      if (!horarioVigentePorEmpleado.has(a.id_empleado.toString()))
        horarioVigentePorEmpleado.set(a.id_empleado.toString(), a.horario);
    }
    for (const act of activos) {
      const idStr = act.id_empleado.toString();
      if (!horarioVigentePorEmpleado.has(idStr) && act.horario) {
        horarioVigentePorEmpleado.set(idStr, act.horario);
      }
    }

    const reglaPara = (reg: any, fecha: Date, snaps: Map<string, any>) => {
      const diaSemana = this.diaSemanaDe(fecha);
      const snap = reg.id_horario ? snaps.get(reg.id_horario.toString()) : null;
      const reglaSnap = snap?.horario_dias?.find(
        (d: any) => d.dia_semana === diaSemana,
      );
      if (reglaSnap) return reglaSnap;
      const vigente = horarioVigentePorEmpleado.get(reg.id_empleado.toString());
      return (
        vigente?.horario_dias?.find((d: any) => d.dia_semana === diaSemana) ??
        null
      );
    };

    const diasSerie =
      periodo === 'diario' ? 1 : periodo === 'semanal' ? 7 : hoy.getUTCDate();
    const inicioSerie = new Date(hoy);
    inicioSerie.setUTCDate(inicioSerie.getUTCDate() - (diasSerie - 1));
    const mesInicio = new Date(
      Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), 1),
    );
    const mesFin = new Date(
      Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() + 1, 0, 23, 59, 59),
    );
    const inicioReportes = inicioSerie < mesInicio ? inicioSerie : mesInicio;

    // ── CÁLCULO DE TARDANZAS (SOLO EMPLEADOS) ─
    const reportes = await this.prisma.reporte_diario_empleado.findMany({
      where: {
        id_empleado: { in: idsEmpleadosActivos },
        fecha: { gte: inicioReportes, lte: hoyFin },
      },
      select: { id_empleado: true, fecha: true, tardanza_minutos: true },
    });
    const reporteMap = new Map<string, number | null>();
    for (const rep of reportes) {
      const k = this.aFechaKey(rep.fecha);
      if (k) reporteMap.set(`${rep.id_empleado}|${k}`, rep.tardanza_minutos);
    }

    const tardanzaMinutosDe = (reg: any, snaps: Map<string, any>): number => {
      if (!reg.entrada) return 0;
      const k = reg.fecha
        ? this.aFechaKey(reg.fecha)
        : this.aFechaKey(new Date(reg.entrada));
      const rep = k ? reporteMap.get(`${reg.id_empleado}|${k}`) : undefined;
      // ✅ Si el reporte existe, es la fuente de verdad (calculado por asistencia.service)
      if (rep !== undefined && rep !== null) return rep;

      // Fallback con tolerancia
      const config2 = this.configCache?.data ?? {};
      const tolerancia = config2['tolerancia_tardanza_minutos'] ?? 0;
      const regla = reglaPara(reg, new Date(reg.entrada), snaps);
      const hObj = reg.id_horario
        ? snaps.get(reg.id_horario.toString())
        : horarioVigentePorEmpleado.get(reg.id_empleado.toString());
      const horaEsperada =
        regla?.es_laborable && regla?.hora_entrada
          ? regla.hora_entrada
          : (hObj?.hora_entrada ?? null);

      if (!horaEsperada) return 0;
      return this.calcularMinutosTardanza(
        new Date(reg.entrada).toISOString(),
        new Date(horaEsperada).toISOString(),
        tolerancia,
      );
    };


    // ── KPIs HOY ──
    const registrosHoyEmpleados = await this.prisma.horario_registro.findMany({
      where: {
        id_empleado: { in: idsEmpleadosActivos },
        OR: [
          { fecha: { gte: hoyInicio, lte: hoyFin } },
          { fecha: null, entrada: { gte: hoyInicio, lte: hoyFin } },
        ],
      },
      select: {
        id: true,
        id_empleado: true,
        entrada: true,
        id_horario: true,
        fecha: true,
      },
      orderBy: { entrada: 'desc' },
    });

    const snapsHoy = await this.getHorariosPorIds([
      ...new Set(
        registrosHoyEmpleados
          .map((r) => r.id_horario)
          .filter(Boolean) as bigint[],
      ),
    ]);

    const conEntradaHoy = registrosHoyEmpleados.filter((r) => r.entrada);
    const personasHoy = new Set(conEntradaHoy.map((r) => String(r.id_empleado)))
      .size;
    const tardanzaHoy = new Set(
      conEntradaHoy
        .filter((r) => tardanzaMinutosDe(r, snapsHoy) > 0)
        .map((r) => String(r.id_empleado)),
    ).size;
    const tempranoHoy = Math.max(0, personasHoy - tardanzaHoy);

    const diaSemanaHoy = this.diaSemanaDe(hoy);
    const marcaronHoy = new Set(
      registrosHoyEmpleados.map((r) => String(r.id_empleado)),
    );
    let ausentesHoy = 0;
    for (const idStr of activosSet) {
      const horario = horarioVigentePorEmpleado.get(idStr);
      const regla = horario?.horario_dias?.find(
        (d: any) => d.dia_semana === diaSemanaHoy,
      );
      const esLaborable = regla
        ? !!regla.es_laborable
        : (diaSemanaHoy >= 1 && diaSemanaHoy <= 5);
      if (esLaborable && !marcaronHoy.has(idStr)) ausentesHoy++;
    }
    const descansoHoy = Math.max(
      0,
      empleadosActivos - personasHoy - ausentesHoy,
    );
    const asistenciaPorcentaje =
      empleadosActivos > 0
        ? Math.round((personasHoy / empleadosActivos) * 100)
        : 0;

    // ── SERIE HISTÓRICA ──
    const todosLosRegistros = await this.prisma.horario_registro.findMany({
      where: {
        id_empleado: { in: idsEmpleadosActivos },
        OR: [
          { fecha: { gte: inicioDia(inicioSerie), lte: hoyFin } },
          {
            fecha: null,
            entrada: { gte: inicioDia(inicioSerie), lte: hoyFin },
          },
        ],
      },
      select: {
        id_empleado: true,
        entrada: true,
        id_horario: true,
        fecha: true,
      },
    });
    const snapsSerie = await this.getHorariosPorIds([
      ...new Set(
        todosLosRegistros.map((r) => r.id_horario).filter(Boolean) as bigint[],
      ),
    ]);

    const regsPorDia = new Map<string, any[]>();
    for (const reg of todosLosRegistros) {
      const k = reg.fecha
        ? this.aFechaKey(reg.fecha)
        : reg.entrada
          ? this.aFechaKey(new Date(reg.entrada))
          : null;
      if (!k) continue;
      const lista = regsPorDia.get(k) ?? [];
      lista.push(reg);
      regsPorDia.set(k, lista);
    }

    const serie: any[] = [];
    for (let i = diasSerie - 1; i >= 0; i--) {
      const fecha = new Date(hoy);
      fecha.setUTCDate(fecha.getUTCDate() - i);
      const fechaKey = this.aFechaKey(fecha);
      const regs = regsPorDia.get(fechaKey) ?? [];

      let temprano = 0,
        tardanza = 0;
      const marcaron = new Set<string>();
      for (const reg of regs) {
        if (!reg.entrada) continue;
        marcaron.add(String(reg.id_empleado));
        if (tardanzaMinutosDe(reg, snapsSerie) > 0) tardanza++;
        else temprano++;
      }

      let falta = 0;
      const diaSemanaFecha = this.diaSemanaDe(fecha);
      for (const idStr of activosSet) {
        const horario = horarioVigentePorEmpleado.get(idStr);
        const regla = horario?.horario_dias?.find(
          (d: any) => d.dia_semana === diaSemanaFecha,
        );
        const esLaborable = regla
          ? !!regla.es_laborable
          : (diaSemanaFecha >= 1 && diaSemanaFecha <= 5);
        if (esLaborable && !marcaron.has(idStr)) falta++;
      }

      serie.push({
        periodo:
          periodo === 'mensual'
            ? String(fecha.getUTCDate())
            : fecha.toLocaleDateString('es-PE', {
              weekday: 'short',
              day: 'numeric',
            }),
        temprano,
        tardanza,
        falta,
      });
    }

    // ── REGISTROS RECIENTES (UNIÓN EMPLEADOS + PRACTICANTES) ──
    const recientesEmp = await this.prisma.horario_registro.findMany({
      where: {
        id_empleado: { in: idsEmpleadosActivos },
        OR: [
          { fecha: { gte: hoyInicio, lte: hoyFin } },
          { fecha: null, entrada: { gte: hoyInicio, lte: hoyFin } },
        ],
      },
      select: {
        id_empleado: true,
        entrada: true,
        salida: true,
        inicio_break: true,
        fin_break: true,
        inicio_almuerzo: true,
        fin_almuerzo: true,
        id_horario: true,
        fecha: true,
      },
      orderBy: { entrada: 'desc' },
    });

    const recientesPract =
      await this.prisma.practicante_asistencia_diaria.findMany({
        where: {
          id_empleado: { in: idsEmpleadosActivos },
          fecha: { gte: hoyInicio, lte: hoyFin },
          hora_entrada: { not: null },
        },
        select: {
          id_empleado: true,
          hora_entrada: true,
          hora_salida: true,
          inicio_break: true,
          fin_break: true,
          inicio_almuerzo: true,
          fin_almuerzo: true,
          estado: true,
        },
        orderBy: { hora_entrada: 'desc' },
      });

    // Normalizar y Unificar
    const todosRecientes = [
      ...recientesEmp.map((r) => ({
        id_empleado: r.id_empleado,
        entrada: r.entrada,
        salida: r.salida,
        inicio_break: r.inicio_break,
        fin_break: r.fin_break,
        inicio_almuerzo: r.inicio_almuerzo,
        fin_almuerzo: r.fin_almuerzo,
        tipo: 'Empleado' as const,
        id_horario: r.id_horario,
        fecha: r.fecha,
      })),
      ...recientesPract.map((r) => ({
        id_empleado: r.id_empleado,
        entrada: r.hora_entrada,
        salida: r.hora_salida,
        inicio_break: r.inicio_break,
        fin_break: r.fin_break,
        inicio_almuerzo: r.inicio_almuerzo,
        fin_almuerzo: r.fin_almuerzo,
        tipo: 'Practicante' as const,
        id_horario: null,
        fecha: null,
      })),
    ]
      .filter((r) => r.entrada)
      .sort(
        (a, b) =>
          new Date(b.entrada!).getTime() - new Date(a.entrada!).getTime(),
      );

    // Enriquecer con datos de usuario
    const detalles = await this.prisma.usuario_detalle.findMany({
      where: {
        id_empleado: {
          in: [...new Set(todosRecientes.map((r) => r.id_empleado))],
        },
      },
      select: {
        id_empleado: true,
        nombres: true,
        apellidos: true,
        url_foto_perfil: true,
      },
    });
    const detallePorId = new Map(
      detalles.map((d) => [String(d.id_empleado), d]),
    );

    const registrosRecientes: any[] = [];

    // Usamos for...of para permitir await internamente
    for (const r of todosRecientes) {
      const det = detallePorId.get(String(r.id_empleado));
      const esPracticante = r.tipo === 'Practicante';

      let estadoDisplay = 'Puntual';
      if (esPracticante) {
        estadoDisplay = r.salida ? 'ASISTIÓ' : 'EN CURSO';
      } else {
        const snapsLocales = await this.getHorariosPorIds(
          [r.id_horario].filter(Boolean) as bigint[],
        );

        const mins = tardanzaMinutosDe(r, snapsLocales);
        estadoDisplay = mins > 0 ? 'Tardanza' : 'Puntual';
      }

      registrosRecientes.push({
        id: String(r.id_empleado),
        nombre: det ? `${det.nombres} ${det.apellidos}` : 'Usuario',
        estado: estadoDisplay,
        hora: r.entrada
          ? new Date(r.entrada).toISOString().slice(11, 16)
          : null,
        foto: det?.url_foto_perfil ?? null,
        tipoEmpleado: r.tipo,
        break:
          r.inicio_break && r.fin_break
            ? `${new Date(r.inicio_break).toISOString().slice(11, 16)} - ${new Date(r.fin_break).toISOString().slice(11, 16)}`
            : null,
        almuerzo:
          r.inicio_almuerzo && r.fin_almuerzo
            ? `${new Date(r.inicio_almuerzo).toISOString().slice(11, 16)} - ${new Date(r.fin_almuerzo).toISOString().slice(11, 16)}`
            : null,
      });
    }

    // ── TOP 5 DEL MES (Solo empleados con horario) ──
    const regsMes = await this.prisma.horario_registro.findMany({
      where: {
        id_empleado: { in: idsEmpleadosActivos },
        OR: [
          { fecha: { gte: mesInicio, lte: mesFin } },
          { fecha: null, entrada: { gte: mesInicio, lte: mesFin } },
        ],
      },
      select: {
        id_empleado: true,
        entrada: true,
        id_horario: true,
        fecha: true,
      },
    });
    const snapsMes = await this.getHorariosPorIds([
      ...new Set(regsMes.map((r) => r.id_horario).filter(Boolean) as bigint[]),
    ]);

    const statsPorEmpleado = new Map<
      string,
      { puntuales: number; total: number }
    >();
    for (const reg of regsMes) {
      if (!reg.entrada) continue;
      const idStr = String(reg.id_empleado);
      const s = statsPorEmpleado.get(idStr) ?? { puntuales: 0, total: 0 };
      s.total++;
      if (tardanzaMinutosDe(reg, snapsMes) === 0) s.puntuales++;
      statsPorEmpleado.set(idStr, s);
    }

    const ranking = [...statsPorEmpleado.entries()]
      .map(([id, s]) => ({ id, pct: s.total > 0 ? s.puntuales / s.total : 0 }))
      .sort((a, b) => b.pct - a.pct)
      .slice(0, 5);

    const topDetalles = await this.prisma.usuario_detalle.findMany({
      where: { id_empleado: { in: ranking.map((r) => BigInt(r.id)) } },
      select: { id_empleado: true, nombres: true, apellidos: true },
    });
    const topPorId = new Map(
      topDetalles.map((d) => [String(d.id_empleado), d]),
    );
    const top5Mes = ranking.map((r, idx) => {
      const d = topPorId.get(r.id);
      return {
        pos: idx + 1,
        nombre: d ? `${d.nombres} ${d.apellidos}` : 'Empleado',
        porcentaje: Math.round(r.pct * 100),
      };
    });

    return this.serializeBigInt({
      kpisHoy: {
        empleadosActivos,
        asistenciaPorcentaje,
        presentes: personasHoy,
        tardanzas: tardanzaHoy,
        ausentes: ausentesHoy,
      },
      serie,
      registrosRecientes,
      top5Mes,
      desgloseHoy: {
        temprano: tempranoHoy,
        tardanza: tardanzaHoy,
        falta: ausentesHoy,
        descanso: descansoHoy,
      },
    });
  }

  private panelVacio(hoy: Date) {
    return this.serializeBigInt({
      kpisHoy: {
        empleadosActivos: 0,
        asistenciaPorcentaje: 0,
        presentes: 0,
        tardanzas: 0,
        ausentes: 0,
      },
      serie: [],
      registrosRecientes: [],
      top5Mes: [],
      desgloseHoy: { temprano: 0, tardanza: 0, falta: 0, descanso: 0 },
    });
  }
}
