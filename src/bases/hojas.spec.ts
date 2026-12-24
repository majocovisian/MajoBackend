import { inicioDiaLima, inicioSemanaVisible } from './hojas';

describe('hojas de ventas', () => {
  it.each([
    ['lunes', '2026-12-21T15:00:00Z', '2026-12-21'],
    ['jueves', '2026-12-24T15:00:00Z', '2026-12-21'],
    ['sábado', '2026-12-26T15:00:00Z', '2026-12-21'],
    ['domingo', '2026-12-27T15:00:00Z', '2026-12-21'],
    ['lunes UTC, aún domingo en Lima', '2026-12-28T04:59:00Z', '2026-12-21'],
    ['lunes en Lima', '2026-12-28T05:00:00Z', '2026-12-28'],
    ['cambio de año', '2027-01-01T15:00:00Z', '2026-12-28'],
  ])('la semana empieza el lunes: %s', (_, ahora, esperado) => {
    expect(inicioSemanaVisible(new Date(ahora))).toEqual(
      inicioDiaLima(esperado),
    );
  });

  it('el día empieza a medianoche de Lima', () => {
    expect(inicioDiaLima('2026-12-31', 1).toISOString()).toBe(
      '2027-01-01T05:00:00.000Z',
    );
  });
});
