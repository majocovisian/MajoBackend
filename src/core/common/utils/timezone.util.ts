import { formatInTimeZone, fromZonedTime, toZonedTime } from 'date-fns-tz';

export const PERU_TZ = 'America/Lima';


export function peruNaiveToUTC(naiveDate: Date): Date {
  return fromZonedTime(naiveDate, PERU_TZ);
}

export function utcToPeru(utcDate: Date): Date {
  return toZonedTime(utcDate, PERU_TZ);
}

export function nowInPeru(): Date {
  return new Date();
}

export function formatPeru(
  utcDate: Date,
  formatStr: string = 'yyyy-MM-dd HH:mm:ss',
): string {
  return formatInTimeZone(utcDate, PERU_TZ, formatStr);
}

export function startOfDayPeru(referenceDate?: Date): Date {
  const ref = referenceDate ?? new Date();
  const peruDate = toZonedTime(ref, PERU_TZ);
  peruDate.setHours(0, 0, 0, 0);
  return fromZonedTime(peruDate, PERU_TZ);
}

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

export function diffMinutes(a: Date, b: Date): number {
  return Math.floor((a.getTime() - b.getTime()) / 60000);
}

export function diffSeconds(a: Date, b: Date): number {
  return Math.floor((a.getTime() - b.getTime()) / 1000);
}
