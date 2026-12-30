import { BadRequestException } from '@nestjs/common';
import { textoCambio } from '../historial';

export type TipoColumna =
  'texto' | 'comentario' | 'seleccion' | 'opciones' | 'estado' | 'usuario';

export type Columna = {
  id: string;
  nombre: string;
  tipo: TipoColumna;
  catalogo?: string;
  opciones?: { nombre: string; color?: string }[];
  /** Agrupa las columnas que se llenan juntas. */
  etapa?: string;
  obligatoria?: boolean;
};

export type Datos = Record<string, string>;

export const LARGO_MAXIMO: Record<TipoColumna, number> = {
  texto: 500,
  comentario: 2000,
  seleccion: 200,
  opciones: 200,
  estado: 200,
  usuario: 200,
};

/** Campos obligatorios de cada etapa iniciada, y orden entre las etapas que tienen estado. */
export function validarEtapas(columnas: Columna[], datos: Datos) {
  const iniciada = (etapa?: string) =>
    etapa === 'Registro' ||
    columnas.some((c) => c.etapa === etapa && datos[c.id]);

  const falta = columnas.find(
    (c) => c.obligatoria && !datos[c.id] && iniciada(c.etapa),
  );
  if (falta) {
    throw new BadRequestException(
      `Completa "${falta.nombre}" en ${falta.etapa}`,
    );
  }
  const estados = columnas.filter((c) => c.tipo === 'estado');
  estados.slice(1).forEach((actual, i) => {
    if (iniciada(actual.etapa) && !datos[estados[i].id]) {
      throw new BadRequestException(
        `Primero completa el estado de ${estados[i].etapa}`,
      );
    }
  });
}

/** Lo que se guarda en el historial: comentarios escritos y cambios de estado. */
export function entradasHistorial(
  columnas: Columna[],
  previos: Datos,
  cambios: Datos,
) {
  return columnas.flatMap(({ id, tipo }) => {
    const nuevo = cambios[id];
    if (nuevo === undefined) return [];
    if (tipo === 'comentario' && nuevo) return [{ columna: id, texto: nuevo }];
    if (tipo === 'estado' && nuevo !== (previos[id] ?? '')) {
      const texto = `Estado: ${previos[id] || 'SIN ESTADO'} → ${nuevo || 'SIN ESTADO'}`;
      return [{ columna: id, texto }];
    }
    return [];
  });
}

export function entradasTimeline(
  columnas: Columna[],
  previos: Datos,
  cambios: Datos,
) {
  return columnas.flatMap(({ id, nombre }) => {
    const nuevo = cambios[id];
    const anterior = previos[id] ?? '';
    if (nuevo === undefined || nuevo === anterior) return [];
    return [{ columna: id, texto: textoCambio(nombre, anterior, nuevo) }];
  });
}

/** Columnas cuyo historial se lee junto: las de la misma etapa, o solo ella si no tiene. */
export const mismoHistorial = (columnas: Columna[], columna: Columna) =>
  columna.etapa
    ? columnas.filter((c) => c.etapa === columna.etapa).map((c) => c.id)
    : [columna.id];
