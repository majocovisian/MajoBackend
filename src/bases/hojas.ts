const DESFASE_LIMA_HORAS = 5;

export function inicioDiaLima(fecha: string, diasExtra = 0) {
  const [anio, mes, dia] = fecha.split('-').map(Number);
  return new Date(Date.UTC(anio, mes - 1, dia + diasExtra, DESFASE_LIMA_HORAS));
}

export function inicioSemanaVisible(ahora = new Date()) {
  const hoy = new Date(ahora.getTime() - DESFASE_LIMA_HORAS * 3_600_000);
  const diasDesdeLunes = (hoy.getUTCDay() + 6) % 7;
  return inicioDiaLima(hoy.toISOString().slice(0, 10), -diasDesdeLunes);
}

export function inicioMesVisible(ahora = new Date()) {
  const hoy = new Date(ahora.getTime() - DESFASE_LIMA_HORAS * 3_600_000);
  const anio = hoy.getUTCFullYear();
  const mes = hoy.getUTCMonth();
  const ultimoDia = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  const dia = Math.min(hoy.getUTCDate(), ultimoDia);
  return new Date(Date.UTC(anio, mes - 1, dia, DESFASE_LIMA_HORAS));
}
