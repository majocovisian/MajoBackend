export const CUOTA_MES_MIN = 9600;

export function calcularArrastreMin(
  rows: { fecha: Date; minutos_trabajados: number | null }[],
  mesKey: string,
  cuota: number = CUOTA_MES_MIN,
): number {
  const porMes = new Map<string, number>();
  for (const r of rows) {
    const k = r.fecha.toISOString().slice(0, 7);
    if (k >= mesKey) continue;
    porMes.set(k, (porMes.get(k) ?? 0) + (r.minutos_trabajados || 0));
  }
  if (!porMes.size) return 0;

  const primero = [...porMes.keys()].sort()[0];
  let [a, m] = primero.split('-').map(Number);
  let arrastre = 0;

  while (true) {
    const k = `${a}-${String(m).padStart(2, '0')}`;
    if (k >= mesKey) break;
    arrastre = Math.max(0, cuota + arrastre - (porMes.get(k) ?? 0));
    m++;
    if (m > 12) {
      m = 1;
      a++;
    }
  }
  return arrastre;
}
