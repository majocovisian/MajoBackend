// Los días de un horario (`horario_dias`) están versionados: cada fila rige
// desde `vigente_desde` hasta `vigente_hasta` (null = sin fin). Todo cálculo
// que necesite "la regla de un día" debe pasar por aquí con la fecha del día,
// para que editar un horario no altere el pasado.

export interface DiaHorarioVersionado {
  dia_semana: number;
  es_laborable?: boolean | null;
  hora_entrada?: Date | null;
  hora_salida?: Date | null;
  vigente_desde?: Date | string | null;
  vigente_hasta?: Date | string | null;
}

const clave = (d: Date | string): string =>
  (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10);

/** Regla del día de la semana vigente en `fecha` (la versión más reciente que ya rige). */
export function reglaPorFecha<T extends DiaHorarioVersionado>(
  dias: T[] | null | undefined,
  diaSemana: number,
  fecha: Date | string,
): T | undefined {
  if (!dias?.length) return undefined;
  const f = clave(fecha);
  let elegida: T | undefined;
  for (const d of dias) {
    if (d.dia_semana !== diaSemana) continue;
    const desde = d.vigente_desde ? clave(d.vigente_desde) : '0000-00-00';
    const hasta = d.vigente_hasta ? clave(d.vigente_hasta) : null;
    if (desde > f) continue;
    if (hasta !== null && hasta < f) continue;
    if (
      !elegida ||
      desde >
        (elegida.vigente_desde ? clave(elegida.vigente_desde) : '0000-00-00')
    )
      elegida = d;
  }
  return elegida;
}

/** Una regla por día de la semana, las vigentes en `fecha`. */
export function diasVigentes<T extends DiaHorarioVersionado>(
  dias: T[] | null | undefined,
  fecha: Date | string,
): T[] {
  const out: T[] = [];
  for (let ds = 1; ds <= 7; ds++) {
    const r = reglaPorFecha(dias, ds, fecha);
    if (r) out.push(r);
  }
  return out;
}

/** Tolerancia de tardanza, en minutos: 0 (07:00 es puntual, 07:01 es tardanza). */
export const TOLERANCIA_TARDANZA_MIN = 0;

/**
 * Minutos de tardanza de una entrada respecto a la hora programada del día.
 * Se compara a precisión de minuto (07:00:45 sigue siendo 07:00): hasta la hora
 * programada es puntual (0); desde el minuto siguiente es tardanza.
 */
export function minutosTardanza(
  entrada: Date | string | null | undefined,
  horaProgramada: Date | string | null | undefined,
): number {
  if (!entrada || !horaProgramada) return 0;
  const real = new Date(entrada);
  const prog = new Date(horaProgramada);
  if (Number.isNaN(real.getTime()) || Number.isNaN(prog.getTime())) return 0;
  const esperada = Date.UTC(
    real.getUTCFullYear(),
    real.getUTCMonth(),
    real.getUTCDate(),
    prog.getUTCHours(),
    prog.getUTCMinutes(),
    0,
  );
  const diff = Math.floor((real.getTime() - esperada) / 60000);
  return diff > TOLERANCIA_TARDANZA_MIN ? diff : 0;
}
