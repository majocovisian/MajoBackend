import { horasDeHorario, registrarCambioHorario } from './historial-cambios';

export interface PeriodoHorario {
  id_horario: bigint;
  fecha_inicio: Date;
  fecha_fin: Date | null;
  horario: any;
}

const clave = (d: Date | string): string =>
  (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10);

const diaAnterior = (d: Date): Date => new Date(d.getTime() - 86_400_000);

export function horarioEnFecha(
  periodos: PeriodoHorario[] | null | undefined,
  fecha: Date | string,
  respaldo: any | null = null,
): any | null {
  if (!periodos?.length) return respaldo;
  const f = clave(fecha);
  let elegido: PeriodoHorario | null = null;
  let primero: PeriodoHorario = periodos[0];
  for (const p of periodos) {
    if (clave(p.fecha_inicio) < clave(primero.fecha_inicio)) primero = p;
    if (clave(p.fecha_inicio) > f) continue;
    if (p.fecha_fin && clave(p.fecha_fin) < f) continue;
    if (!elegido || clave(p.fecha_inicio) >= clave(elegido.fecha_inicio))
      elegido = p;
  }
  if (elegido) return elegido.horario ?? respaldo;
  if (f < clave(primero.fecha_inicio)) return primero.horario ?? respaldo;
  return respaldo;
}

export async function cargarPeriodos(
  prisma: any,
  ids: bigint[],
): Promise<Map<string, PeriodoHorario[]>> {
  const mapa = new Map<string, PeriodoHorario[]>();
  if (!ids.length) return mapa;
  const filas = await prisma.empleado_horario.findMany({
    where: { id_empleado: { in: ids } },
    include: { horario: { include: { horario_dias: true } } },
    orderBy: [{ fecha_inicio: 'asc' }, { id: 'asc' }],
  });
  for (const f of filas) {
    const k = f.id_empleado.toString();
    mapa.set(k, [
      ...(mapa.get(k) ?? []),
      {
        id_horario: f.id_horario,
        fecha_inicio: f.fecha_inicio,
        fecha_fin: f.fecha_fin,
        horario: f.horario,
      },
    ]);
  }
  return mapa;
}

export async function cargarContextoHorario(prisma: any, idEmpleado: bigint) {
  const [periodos, det] = await Promise.all([
    cargarPeriodos(prisma, [idEmpleado]),
    prisma.usuario_detalle.findUnique({
      where: { id_empleado: idEmpleado },
      select: { horario: { include: { horario_dias: true } } },
    }),
  ]);
  return {
    periodos: periodos.get(idEmpleado.toString()) ?? [],
    respaldo: det?.horario ?? null,
  };
}

export async function obtenerHorarioEmpleado(
  prisma: any,
  idEmpleado: bigint,
  fecha: Date | string,
): Promise<any | null> {
  const { periodos, respaldo } = await cargarContextoHorario(
    prisma,
    idEmpleado,
  );
  return horarioEnFecha(periodos, fecha, respaldo);
}

export async function registrarAsignacion(
  tx: any,
  idEmpleado: bigint,
  idHorario: bigint | null,
  hoy: Date,
  autor: bigint | null = null,
): Promise<void> {
  const abierto = await tx.empleado_horario.findFirst({
    where: { id_empleado: idEmpleado, fecha_fin: null },
    orderBy: { fecha_inicio: 'desc' },
    include: { horario: { include: { horario_dias: true } } },
  });
  if (abierto && idHorario !== null && abierto.id_horario === idHorario) return;
  if (!abierto && idHorario === null) return;

  const nuevo =
    idHorario !== null
      ? await tx.horario.findUnique({
          where: { id: idHorario },
          include: { horario_dias: true },
        })
      : null;
  const antes = horasDeHorario(abierto?.horario, hoy);
  const despues = horasDeHorario(nuevo, hoy);
  await registrarCambioHorario(tx, {
    tipo: 'asignacion',
    id_empleado: idEmpleado,
    id_horario: idHorario,
    fecha_afectada: hoy,
    hora_entrada_anterior: antes.entrada,
    hora_salida_anterior: antes.salida,
    hora_entrada_nueva: despues.entrada,
    hora_salida_nueva: despues.salida,
    detalle: `Horario asignado: ${abierto?.horario?.nombre ?? 'sin horario'} → ${nuevo?.nombre ?? 'sin horario'}`,
    modificado_por: autor,
  });

  if (abierto) {
    if (clave(abierto.fecha_inicio) >= clave(hoy)) {
      await tx.empleado_horario.delete({ where: { id: abierto.id } });
    } else {
      await tx.empleado_horario.update({
        where: { id: abierto.id },
        data: { fecha_fin: diaAnterior(hoy), actualizado_en: new Date() },
      });
    }
  }
  if (idHorario !== null) {
    await tx.empleado_horario.create({
      data: {
        id_empleado: idEmpleado,
        id_horario: idHorario,
        fecha_inicio: hoy,
      },
    });
  }
}

export function motivoBloqueoMasivo(a: {
  tieneHorario: boolean;
  esLaborable: boolean;
  esFuturo: boolean;
}): string | null {
  if (!a.tieneHorario) return 'El empleado no tiene un horario asignado ese día.';
  if (a.esFuturo) return 'Día futuro.';
  if (!a.esLaborable) return 'Día no laborable según su horario.';
  return null;
}
