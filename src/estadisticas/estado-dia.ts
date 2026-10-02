// ÚNICA fuente de verdad del estado de un día de asistencia.
// Estadísticas es "el dios" de la asistencia: todas las vistas (calendarios,
// reporte del día, panel admin, equipos, ranking) deben decidir puntual /
// tardanza / falta / justificado llamando a esta función, nunca con lógica propia.
import { minutosTardanza } from '../horarios/regla-horario';

export type EstadoDia =
  | 'libre'
  | 'puntual'
  | 'tardanza'
  | 'falta'
  | 'justificado'
  | 'pendiente'
  | 'feriado'
  | 'no_laborable';

export interface EntradaEstadoDia {
  /** Hora de entrada marcada; null = sin marcación ese día. */
  entrada: Date | string | null;
  /** Regla del día dentro del horario que regía ese día (null si no hay fila). */
  regla: any | null;
  /** El empleado no tenía ningún horario ese día. */
  sinHorario: boolean;
  /** 1 = lunes … 7 = domingo. */
  diaSemana: number;
  feriado: any | null;
  /** Estado de la justificación que cubre el día, si la hay. */
  justificacion: 'aprobado' | 'pendiente' | 'rechazado' | string | null;
  esFuturo: boolean;
  esHoy: boolean;
  /** Minutos transcurridos del día en Lima (para saber si la jornada terminó). */
  ahoraMin: number;
}

export interface ResultadoEstadoDia {
  estado: EstadoDia;
  esLaborable: boolean;
  sinHorario: boolean;
  /** Minutos de tardanza (0 si es puntual o el día no es laborable). */
  tardanzaMinutos: number;
  /** Hoy y la jornada aún no termina: sin marcar NO es falta todavía. */
  jornadaEnCurso: boolean;
  /** Entrada y salida programadas (HH:MM) si el día es laborable. */
  horarioProgramado: { entrada: string | null; salida: string | null } | null;
}

const hhmm = (d: Date | string | null | undefined): string | null =>
  d ? new Date(d).toISOString().slice(11, 16) : null;

/**
 * Reglas:
 *  - Con marcación: puntual si llegó a la hora o antes; tardanza desde el
 *    minuto siguiente (tolerancia 0).
 *  - Sin marcación en día laborable: falta (hoy, solo cuando termina la jornada).
 *  - La justificación solo cambia una tardanza o una falta, nunca un día puntual.
 *  - Día fuera del horario (descanso, feriado): no es puntual ni tardanza.
 *  - Sin horario: no hay contra qué evaluar (sin faltas ni tardanzas).
 */
export function decidirEstadoDia(a: EntradaEstadoDia): ResultadoEstadoDia {
  const { regla, feriado, sinHorario } = a;

  let esLaborable = regla
    ? !!regla.es_laborable
    : sinHorario
      ? false
      : a.diaSemana >= 1 && a.diaSemana <= 5;
  if (feriado && !feriado.es_laborable) esLaborable = false;
  if (feriado?.tipo === 'jornada_parcial') esLaborable = true;

  const horarioProgramado =
    regla && regla.es_laborable !== false && regla.hora_entrada
      ? {
          entrada: hhmm(regla.hora_entrada),
          salida:
            feriado?.es_medio_dia && feriado.hora_limite
              ? hhmm(feriado.hora_limite)
              : hhmm(regla.hora_salida),
        }
      : null;

  const tardanzaMinutos =
    a.entrada && esLaborable && regla?.es_laborable && regla?.hora_entrada
      ? minutosTardanza(a.entrada, regla.hora_entrada)
      : 0;

  let jornadaEnCurso = false;
  if (a.esHoy) {
    const salida = horarioProgramado?.salida;
    if (salida) {
      const [sh, sm] = salida.split(':').map(Number);
      jornadaEnCurso = a.ahoraMin < sh * 60 + sm;
    } else jornadaEnCurso = true;
  }

  const aprobado = a.justificacion === 'aprobado';
  const pendiente = a.justificacion === 'pendiente';
  let estado: EstadoDia = 'libre';

  if (a.entrada) {
    if (sinHorario) estado = 'libre';
    else if (!esLaborable)
      estado =
        feriado && feriado.tipo === 'feriado' ? 'feriado' : 'no_laborable';
    else if (tardanzaMinutos > 0)
      estado = aprobado ? 'justificado' : pendiente ? 'pendiente' : 'tardanza';
    else estado = 'puntual';
  } else if (feriado && !feriado.es_laborable) {
    estado = feriado.tipo === 'feriado' ? 'feriado' : 'no_laborable';
  } else if (sinHorario) {
    estado = 'libre';
  } else if (esLaborable) {
    if (aprobado) estado = 'justificado';
    else if (pendiente) estado = 'pendiente';
    else if (!a.esFuturo && !jornadaEnCurso) estado = 'falta';
  } else {
    estado = 'no_laborable';
  }

  return {
    estado,
    esLaborable,
    sinHorario,
    tardanzaMinutos,
    jornadaEnCurso,
    horarioProgramado,
  };
}
