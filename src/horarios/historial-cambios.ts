import { reglaPorFecha } from './regla-horario';

export type TipoCambioHorario = 'asignacion' | 'plantilla' | 'registro';

export interface CambioHorario {
  tipo: TipoCambioHorario;
  id_empleado?: bigint | null;
  id_horario?: bigint | null;
  fecha_afectada?: Date | null;
  hora_entrada_anterior?: Date | null;
  hora_salida_anterior?: Date | null;
  hora_entrada_nueva?: Date | null;
  hora_salida_nueva?: Date | null;
  detalle?: string | null;
  modificado_por?: bigint | null;
}

export interface FiltrosCambiosHorario {
  fecha?: string;
  desde?: string;
  hasta?: string;
  id_empleado?: string;
  tipo?: string;
}

const clave = (d: Date | string): string =>
  (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10);

const hm = (d?: Date | null): string | null =>
  d ? d.toISOString().slice(11, 16) : null;

const diaSemanaDe = (fecha: Date): number => {
  const d = fecha.getUTCDay();
  return d === 0 ? 7 : d;
};

export function horasDeHorario(
  horario: any | null | undefined,
  fecha: Date,
): { entrada: Date | null; salida: Date | null } {
  if (!horario) return { entrada: null, salida: null };
  const regla = reglaPorFecha(horario.horario_dias, diaSemanaDe(fecha), fecha);
  if (regla) {
    if (regla.es_laborable === false) return { entrada: null, salida: null };
    return {
      entrada: regla.hora_entrada ?? horario.hora_entrada ?? null,
      salida: regla.hora_salida ?? horario.hora_salida ?? null,
    };
  }
  return {
    entrada: horario.hora_entrada ?? null,
    salida: horario.hora_salida ?? null,
  };
}

export async function registrarCambioHorario(
  db: any,
  cambio: CambioHorario,
): Promise<void> {
  await db.horario_cambio_log.create({
    data: {
      tipo: cambio.tipo,
      id_empleado: cambio.id_empleado ?? null,
      id_horario: cambio.id_horario ?? null,
      fecha_afectada: cambio.fecha_afectada ?? null,
      hora_entrada_anterior: cambio.hora_entrada_anterior ?? null,
      hora_salida_anterior: cambio.hora_salida_anterior ?? null,
      hora_entrada_nueva: cambio.hora_entrada_nueva ?? null,
      hora_salida_nueva: cambio.hora_salida_nueva ?? null,
      detalle: cambio.detalle ?? null,
      modificado_por: cambio.modificado_por ?? null,
    },
  });
}

const fechaValida = (v?: string): Date | null => {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || clave(d) !== v ? null : d;
};

export async function listarCambiosHorario(
  prisma: any,
  filtros: FiltrosCambiosHorario,
) {
  const where: any = {};
  const fecha = fechaValida(filtros.fecha);
  if (fecha) where.fecha_afectada = fecha;
  const desde = fechaValida(filtros.desde);
  const hasta = fechaValida(filtros.hasta);
  if (desde || hasta) {
    where.creado_en = {};
    if (desde) where.creado_en.gte = new Date(desde.getTime() + 5 * 3_600_000);
    if (hasta)
      where.creado_en.lt = new Date(hasta.getTime() + 29 * 3_600_000);
  }
  if (filtros.id_empleado && /^\d+$/.test(filtros.id_empleado))
    where.id_empleado = BigInt(filtros.id_empleado);
  if (filtros.tipo) where.tipo = filtros.tipo;

  const filas = await prisma.horario_cambio_log.findMany({
    where,
    orderBy: { creado_en: 'desc' },
    take: 500,
    include: { horario: { select: { nombre: true } } },
  });

  const ids = [
    ...new Set(
      filas
        .flatMap((f: any) => [f.id_empleado, f.modificado_por])
        .filter((x: any): x is bigint => x != null)
        .map((x: bigint) => x.toString()),
    ),
  ].map((x) => BigInt(x as string));
  const personas = ids.length
    ? await prisma.usuario_detalle.findMany({
        where: { id_empleado: { in: ids } },
        select: { id_empleado: true, nombres: true, apellidos: true },
      })
    : [];
  const nombre = new Map<string, string>(
    personas.map((p: any) => [
      p.id_empleado.toString(),
      `${p.nombres ?? ''} ${p.apellidos ?? ''}`.trim(),
    ]),
  );
  const nombreDe = (id?: bigint | null) =>
    id != null ? (nombre.get(id.toString()) ?? null) : null;

  return filas.map((f: any) => ({
    id: f.id.toString(),
    tipo: f.tipo,
    id_empleado: f.id_empleado?.toString() ?? null,
    empleado: nombreDe(f.id_empleado),
    id_horario: f.id_horario?.toString() ?? null,
    horario: f.horario?.nombre ?? null,
    fecha_afectada: f.fecha_afectada ? clave(f.fecha_afectada) : null,
    hora_entrada_anterior: hm(f.hora_entrada_anterior),
    hora_salida_anterior: hm(f.hora_salida_anterior),
    hora_entrada_nueva: hm(f.hora_entrada_nueva),
    hora_salida_nueva: hm(f.hora_salida_nueva),
    detalle: f.detalle,
    modificado_por: f.modificado_por?.toString() ?? null,
    modificado_por_nombre: nombreDe(f.modificado_por),
    modificado_en: f.creado_en,
  }));
}
