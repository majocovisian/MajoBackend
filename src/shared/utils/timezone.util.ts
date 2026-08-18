// src/shared/utils/timezone.util.ts
import { formatInTimeZone, fromZonedTime, toZonedTime } from 'date-fns-tz';

export const PERU_TZ = 'America/Lima';

/**
 * Convierte una fecha naive (hora Perú sin TZ) a UTC Date object.
 * Usar para datos LEGACY que están en hora Perú sin metadato de zona.
 */
export function peruNaiveToUTC(naiveDate: Date): Date {
  return fromZonedTime(naiveDate, PERU_TZ);
}

/**
 * Convierte un Date UTC a Date en zona Perú.
 * Útil para comparar horas de configuración (Time) contra timestamps.
 */
export function utcToPeru(utcDate: Date): Date {
  return toZonedTime(utcDate, PERU_TZ);
}

/**
 * Obtiene la fecha/hora ACTUAL como Date (internamente UTC).
 * Reemplaza `new Date()` en toda lógica de negocio.
 */
export function nowInPeru(): Date {
  return new Date();
}

/**
 * Formatea un Date UTC a string en hora Perú.
 * SOLO para responses API / logs / Excel. NUNCA para cálculos.
 */
export function formatPeru(
  utcDate: Date,
  formatStr: string = 'yyyy-MM-dd HH:mm:ss',
): string {
  return formatInTimeZone(utcDate, PERU_TZ, formatStr);
}

/**
 * Obtiene el inicio del día HOY en Perú como Date UTC.
 * Reemplaza `new Date(); d.setHours(0,0,0,0)` que depende del TZ del servidor.
 */
export function startOfDayPeru(referenceDate?: Date): Date {
  const ref = referenceDate ?? new Date();
  const peruDate = toZonedTime(ref, PERU_TZ);
  peruDate.setHours(0, 0, 0, 0);
  return fromZonedTime(peruDate, PERU_TZ);
}

/**
 * Combina una fecha (Date) con una hora configurada (Time from DB)
 * retornando un Date UTC correcto.
 */
export function combineDateWithConfigTime(date: Date, configTime: Date): Date {
  const peruDate = toZonedTime(date, PERU_TZ);
  peruDate.setHours(
    configTime.getHours(),
    configTime.getMinutes(),
    configTime.getSeconds(),
    0,
  );
  return fromZonedTime(peruDate, PERU_TZ);
}

/**
 * Diferencia en minutos entre dos Dates. Positivo si a > b.
 */
export function diffMinutes(a: Date, b: Date): number {
  return Math.floor((a.getTime() - b.getTime()) / 60000);
}

/**
 * Diferencia en segundos entre dos Dates.
 */
export function diffSeconds(a: Date, b: Date): number {
  return Math.floor((a.getTime() - b.getTime()) / 1000);
}
