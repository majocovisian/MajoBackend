import { validarEtapas, type Columna } from './columnas';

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
    nombre: 'Estado',
    tipo: 'estado',
    etapa: `Phone ${n}`,
    obligatoria: true,
  },
];
const columnas = [...fase(1), ...fase(2)];
const phone1 = { phone_1: 'Ana', estado_1: 'Ocupado' };
const phone2 = { phone_2: 'Luis', estado_2: 'Contrata' };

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
