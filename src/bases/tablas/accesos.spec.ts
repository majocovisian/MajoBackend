import { nivelEfectivo } from './accesos.service';

const asesor = { rol: 'Empleado', cargo: 'Asesor Vodafone' };
const otro = { rol: 'Empleado', cargo: 'Contador' };
const supervisor = { rol: 'Supervisor' };

describe('nivelEfectivo', () => {
  it.each([
    [
      'admin siempre edita',
      'personalizada',
      { rol: 'Admin' },
      'ninguno',
      'editar',
    ],
    ['asesor conserva Vodafone', 'vodafone', asesor, undefined, 'editar'],
    [
      'supervisor conserva Vodafone',
      'vodafone',
      supervisor,
      undefined,
      'editar',
    ],
    ['el permiso guardado manda', 'vodafone', asesor, 'ver', 'ver'],
    ['se puede quitar Vodafone', 'vodafone', asesor, 'ninguno', 'ninguno'],
    ['otro cargo no usa Vodafone', 'vodafone', otro, 'editar', 'ninguno'],
    [
      'tabla nueva empieza cerrada',
      'personalizada',
      asesor,
      undefined,
      'ninguno',
    ],
    ['otro cargo con permiso', 'personalizada', otro, 'editar', 'editar'],
    [
      'practicante no usa Vodafone',
      'vodafone',
      { rol: 'Practicante' },
      'editar',
      'ninguno',
    ],
    ['Subida empieza cerrada', 'subida', asesor, undefined, 'ninguno'],
    ['Subida para cualquier cargo', 'subida', otro, 'editar', 'editar'],
  ])('%s', (_, tipo, persona, guardado, esperado) => {
    expect(nivelEfectivo(tipo, persona, guardado)).toBe(esperado);
  });
});
