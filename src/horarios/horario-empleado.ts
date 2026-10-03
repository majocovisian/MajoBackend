// Resuelve QUÉ horario tenía un empleado en una fecha, usando el historial de
// asignaciones (`empleado_horario`). Junto con `regla-horario.ts` (qué regla
// regía ese día dentro del horario) permite evaluar cualquier fecha pasada
// con lo que realmente le correspondía entonces.

export interface PeriodoHorario {
  id_horario: bigint;
  fecha_inicio: Date;
  fecha_fin: Date | null;
  horario: any;
}

const clave = (d: Date | string): string =>
  (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10);

const diaAnterior = (d: Date): Date => new Date(d.getTime() - 86_400_000);

/**
 * Horario de un empleado en `fecha`.
 * - Período que cubre la fecha (el de inicio más reciente).
 * - Fecha anterior a la primera asignación conocida: se asume ese primer horario.
 * - Sin períodos o con huecos: `respaldo` (el horario guardado en su perfil).
 */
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
    // Con el mismo inicio gana la asignación posterior (la lista viene ordenada).
    if (!elegido || clave(p.fecha_inicio) >= clave(elegido.fecha_inicio))
      elegido = p;
  }
  if (elegido) return elegido.horario ?? respaldo;
  if (f < clave(primero.fecha_inicio)) return primero.horario ?? respaldo;
  return respaldo;
}

/** Todos los períodos de asignación de los empleados, agrupados por empleado. */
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

/** Períodos y horario de respaldo (perfil) de un solo empleado. */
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

/**
 * Registra el cambio de horario de un empleado en su historial.
 * `idHorario = null` lo deja sin horario. No toca `usuario_detalle`.
 * Cierra el período abierto el día anterior a `hoy`; si ese período empezó hoy
 * mismo lo elimina (evita períodos de duración cero).
 */
export async function registrarAsignacion(
  tx: any,
  idEmpleado: bigint,
  idHorario: bigint | null,
  hoy: Date,
): Promise<void> {
  const abierto = await tx.empleado_horario.findFirst({
    where: { id_empleado: idEmpleado, fecha_fin: null },
    orderBy: { fecha_inicio: 'desc' },
  });
  if (abierto && idHorario !== null && abierto.id_horario === idHorario) return;
  if (!abierto && idHorario === null) return;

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

/**
 * Regla de la edición masiva de horas: solo se pueden editar los días en que
 * el empleado estaba con el horario que tiene ahora y que son laborables según
 * ese horario. Devuelve el motivo del bloqueo, o null si se puede editar.
 */
export function motivoBloqueoMasivo(a: {
  horarioActualId: string | null;
  horarioDiaId: string | null;
  horarioDiaNombre?: string | null;
  esLaborable: boolean;
  esFuturo: boolean;
}): string | null {
  if (!a.horarioActualId) return 'El empleado no tiene un horario asignado.';
  if (a.esFuturo) return 'Día futuro.';
  if (!a.horarioDiaId) return 'Ese día no tenía un horario asignado.';
  if (a.horarioDiaId !== a.horarioActualId)
    return `Ese día tenía otro horario${a.horarioDiaNombre ? ` (${a.horarioDiaNombre})` : ''}. Solo se puede editar con el horario actual.`;
  if (!a.esLaborable) return 'Día no laborable según su horario.';
  return null;
}

/** Id del horario que tiene el empleado ahora (perfil o período abierto). */
export function horarioActualId(
  periodos: PeriodoHorario[] | null | undefined,
  respaldo: any | null,
): string | null {
  if (respaldo?.id != null) return String(respaldo.id);
  const abierto = (periodos ?? []).find((p) => !p.fecha_fin);
  return abierto ? String(abierto.id_horario) : null;
}
