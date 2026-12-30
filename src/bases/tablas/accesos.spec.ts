import { conSeguimiento, nivelEfectivo } from './accesos.service';

const asesor = { rol: 'Empleado', cargo: 'Asesor Vodafone' };
const otro = { rol: 'Empleado', cargo: 'Contador' };
const supervisor = { rol: 'Supervisor' };
const propia = { esResponsable: true };

describe('nivelEfectivo', () => {
  it.each([
    ['admin siempre edita', 'personalizada', { rol: 'Admin' }, {}, 'editar'],
    ['el asesor edita su tabla', 'vodafone', asesor, propia, 'editar'],
    ['la tabla ajena empieza oculta', 'vodafone', asesor, {}, 'ninguno'],
    [
      'se comparte solo para ver',
      'vodafone',
      asesor,
      { guardado: 'ver' },
      'ver',
    ],
    [
      'se puede ocultar al responsable',
      'vodafone',
      asesor,
      { ...propia, guardado: 'ninguno' },
      'ninguno',
    ],
    [
      'supervisor ve su equipo',
      'vodafone',
      supervisor,
      { esDeSuEquipo: true },
      'editar',
    ],
    ['supervisor no ve otro equipo', 'vodafone', supervisor, {}, 'ninguno'],
    [
      'supervisor también ve las demás tablas de su equipo',
      'subida',
      supervisor,
      { esDeSuEquipo: true },
      'editar',
    ],
    ['la tabla general empieza oculta', 'subida', otro, {}, 'ninguno'],
    [
      'en su tabla de Subida solo registra',
      'subida',
      otro,
      propia,
      'registrar',
    ],
    [
      'un practicante no entra a la tabla general',
      'subida',
      { rol: 'Practicante' },
      { guardado: 'editar' },
      'ninguno',
    ],
    [
      'otro cargo no usa Vodafone',
      'vodafone',
      otro,
      { guardado: 'editar' },
      'ninguno',
    ],
    [
      'otro cargo con permiso',
      'subida',
      otro,
      { guardado: 'editar' },
      'editar',
    ],
  ])('%s', (_, tipo, quien, contexto, esperado) => {
    expect(nivelEfectivo(tipo, quien, contexto)).toBe(esperado);
  });
});

describe('conSeguimiento', () => {
  it('sin lista no filtra', () => {
    expect(conSeguimiento([])).toEqual({});
  });

  it('filtra por estados e incluye sin estado con el 0', () => {
    expect(conSeguimiento([0, 3])).toEqual({
      formulario: {
        OR: [{ id_seguimiento: { in: [3] } }, { id_seguimiento: null }],
      },
    });
  });
});
