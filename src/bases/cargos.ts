export const CARGOS_ASESOR = ['asesor', 'asesor vodafone'];

export function normalizarCargo(cargo?: string | null) {
  return (cargo ?? '')
    .trim()
    .replace(/[\s_]+/g, ' ')
    .toLowerCase();
}

export const esCargoAsesor = (cargo?: string | null) =>
  CARGOS_ASESOR.includes(normalizarCargo(cargo));
