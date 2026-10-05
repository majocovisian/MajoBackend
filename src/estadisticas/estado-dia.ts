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
  entrada: Date | string | null;
  regla: any | null;
  sinHorario: boolean;
  diaSemana: number;
  feriado: any | null;
  justificacion: 'aprobado' | 'pendiente' | 'rechazado' | string | null;
  esFuturo: boolean;
  esHoy: boolean;
  ahoraMin: number;
}

export interface ResultadoEstadoDia {
  estado: EstadoDia;
  esLaborable: boolean;
  sinHorario: boolean;
  tardanzaMinutos: number;
  jornadaEnCurso: boolean;
  horarioProgramado: { entrada: string | null; salida: string | null } | null;
}

const hhmm = (d: Date | string | null | undefined): string | null =>
  d ? new Date(d).toISOString().slice(11, 16) : null;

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
