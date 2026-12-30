import { entradasTimeline, validarEtapas, type Columna } from './columnas';

const fase = (n: number): Columna[] => [
  {
    id: `phone_${n}`,
    nombre: `Phone ${n}`,
    tipo: 'usuario',
    etapa: `Phone ${n}`,
    obligatoria: true,
  },
  {
    id: `estado_${n}`,
    nombre: `Estado ${n}`,
    tipo: 'estado',
    etapa: `Phone ${n}`,
    obligatoria: true,
  },
];
const columnas = [...fase(1), ...fase(2)];
const phone1 = { phone_1: 'Ana', estado_1: 'Ocupado' };
const phone2 = { phone_2: 'Luis', estado_2: 'Contrata' };

describe('entradasTimeline', () => {
  it('registra solo lo que cambió, con su cabecera', () => {
    expect(
      entradasTimeline(columnas, phone1, { ...phone1, estado_1: 'Contrata' }),
    ).toEqual([{ columna: 'estado_1', texto: 'Estado 1: Ocupado → Contrata' }]);
  });
});

describe('validarEtapas', () => {
  it('no deja llenar Phone 2 sin Phone 1', () => {
    expect(() => validarEtapas(columnas, phone2)).toThrow('Phone 1');
  });

  it('no deja llenar Phone 2 con Phone 1 a medias', () => {
    expect(() =>
      validarEtapas(columnas, { phone_1: 'Ana', ...phone2 }),
    ).toThrow('Phone 1');
  });

  it('acepta las fases en orden', () => {
    expect(() => validarEtapas(columnas, phone1)).not.toThrow();
    expect(() =>
      validarEtapas(columnas, { ...phone1, ...phone2 }),
    ).not.toThrow();
  });
});
