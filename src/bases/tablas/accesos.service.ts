import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { JwtPayload } from '../../auth/interfaces/jwt-payload.interface';
import { PrismaService } from '../../core/prisma/prisma.service';
import { esCargoAsesor } from '../cargos';
import { nombreUsuario } from '../nombre-usuario';

export const NIVELES = ['ninguno', 'registrar', 'ver', 'editar'] as const;
export type Nivel = (typeof NIVELES)[number];

export const SECCIONES = ['general', 'base', 'canceladas'] as const;
export type Seccion = (typeof SECCIONES)[number];

export type Accesos = Partial<Record<Seccion, Nivel>>;

type Persona = { rol: string; cargo?: string | null };

export const alcanza = (nivel: Nivel | undefined, minimo: Nivel) =>
  NIVELES.indexOf(nivel ?? 'ninguno') >= NIVELES.indexOf(minimo);

export const seccionesDe = (tipo: string): Seccion[] =>
  tipo === 'vodafone' ? ['base', 'canceladas'] : ['general'];

export const esTablaGeneral = (tipo: string, idResponsable: unknown) =>
  tipo === 'subida' && idResponsable === null;

/** Vodafone reparte clientes entre asesores: solo ellos y sus supervisores. En Subida no entran practicantes. */
export function puedeUsarTabla(tipo: string, { rol, cargo }: Persona) {
  if (tipo === 'subida') {
    return ['Admin', 'Supervisor', 'Empleado'].includes(rol);
  }
  if (rol === 'Admin' || rol === 'Supervisor' || tipo !== 'vodafone') {
    return true;
  }
  return rol === 'Empleado' && esCargoAsesor(cargo);
}

export function conSeguimiento(ids: number[]): Prisma.base_registroWhereInput {
  if (ids.length === 0) return {};
  return {
    formulario: {
      OR: [
        { id_seguimiento: { in: ids.filter((id) => id > 0) } },
        ...(ids.includes(0) ? [{ id_seguimiento: null }] : []),
      ],
    },
  };
}

export function nivelEfectivo(
  tipo: string,
  persona: Persona,
  {
    guardado,
    esResponsable = false,
    esDeSuEquipo = false,
  }: { guardado?: string; esResponsable?: boolean; esDeSuEquipo?: boolean },
): Nivel {
  if (persona.rol === 'Admin') return 'editar';
  if (!puedeUsarTabla(tipo, persona)) return 'ninguno';
  if (guardado) return guardado as Nivel;
  if (persona.rol === 'Supervisor' && esDeSuEquipo) return 'editar';
  if (!esResponsable) return 'ninguno';
  return tipo === 'subida' ? 'registrar' : 'editar';
}

export const DATOS_PERSONA = {
  id: true,
  usuario: true,
  usuario_detalle: {
    select: {
      nombres: true,
      apellidos: true,
      rol: { select: { nombre: true } },
      tipo_empleado: { select: { nombre: true } },
    },
  },
} as const;

export const persona = (u: {
  usuario_detalle: {
    rol: { nombre: string };
    tipo_empleado: { nombre: string } | null;
  } | null;
}) => ({
  rol: u.usuario_detalle?.rol.nombre ?? '',
  cargo: u.usuario_detalle?.tipo_empleado?.nombre ?? null,
});

@Injectable()
export class AccesosService {
  constructor(private readonly prisma: PrismaService) {}

  async seguimientosVendedor({ id, rol }: JwtPayload) {
    if (rol !== 'Empleado') return null;
    const vendedor = await this.prisma.usuario.findFirst({
      where: { id: BigInt(id), es_vendedor_vodafone: true },
      select: { vendedor_vodafone_seguimientos: true },
    });
    return vendedor?.vendedor_vodafone_seguimientos ?? null;
  }

  async esVendedorVodafone(user: JwtPayload) {
    return (await this.seguimientosVendedor(user)) !== null;
  }

  async idsEquipo(idSupervisor: bigint) {
    const equipos = await this.prisma.equipo.findMany({
      where: { supervisor_id: idSupervisor },
      select: { id: true },
    });
    const equipoIds = equipos.map((e) => e.id);
    if (equipoIds.length === 0) return new Set<string>();

    const fusionados = await this.prisma.grupo_fusionado_equipo.findMany({
      where: {
        grupo_fusionado: {
          grupo_fusionado_equipo: { some: { id_equipo: { in: equipoIds } } },
        },
      },
      select: { id_equipo: true },
    });

    const miembros = await this.prisma.equipo_miembro.findMany({
      where: {
        id_equipo: {
          in: [
            ...new Set([...equipoIds, ...fusionados.map((f) => f.id_equipo)]),
          ],
        },
      },
      select: { id_empleado: true },
    });
    return new Set(miembros.map((m) => m.id_empleado.toString()));
  }

  async tablasDe(user: JwtPayload) {
    const equipo =
      user.rol === 'Supervisor'
        ? await this.idsEquipo(BigInt(user.id))
        : new Set<string>();
    const tablas = await this.prisma.venta_tabla.findMany({
      where: { activo: true, plantilla: { activo: true } },
      orderBy: [{ plantilla: { orden: 'asc' } }, { nombre: 'asc' }],
      include: {
        plantilla: true,
        responsable: { select: DATOS_PERSONA },
        permisos: { where: { id_usuario: BigInt(user.id) } },
      },
    });
    return tablas
      .map(({ permisos, ...tabla }) => {
        const accesos: Accesos = Object.fromEntries(
          seccionesDe(tabla.plantilla.tipo).map((seccion) => [
            seccion,
            nivelEfectivo(tabla.plantilla.tipo, user, {
              guardado: permisos.find((p) => p.seccion === seccion)?.nivel,
              esResponsable: Number(tabla.id_responsable) === user.id,
              esDeSuEquipo: equipo.has(String(tabla.id_responsable)),
            }),
          ]),
        );
        const seguimientos =
          permisos.find((p) => p.seccion === 'canceladas')?.seguimientos ?? [];
        return { ...tabla, accesos, seguimientos };
      })
      .filter((t) =>
        Object.values(t.accesos).some((nivel) => alcanza(nivel, 'registrar')),
      );
  }

  async exigirTabla(id: number, user: JwtPayload, minimo: Nivel) {
    const tabla = (await this.tablasDe(user)).find(
      (t) => Number(t.id) === id && t.plantilla.tipo !== 'vodafone',
    );
    if (!tabla) throw new NotFoundException('Tabla no encontrada');
    if (!alcanza(tabla.accesos.general, minimo)) {
      throw new ForbiddenException(
        'No tienes permiso para hacer esto en la tabla',
      );
    }
    return tabla;
  }

  async propietariosVodafone(user: JwtPayload, minimo: Nivel) {
    const tablas = (await this.tablasDe(user)).filter(
      (t) => t.plantilla.tipo === 'vodafone' && t.id_responsable !== null,
    );
    const con = (seccion: Seccion) =>
      tablas
        .filter((t) => alcanza(t.accesos[seccion], minimo))
        .map((t) => t.id_responsable as bigint);
    return {
      base: con('base'),
      canceladas: con('canceladas'),
      seguimientos: new Map(
        tablas.map((t) => [t.id_responsable as bigint, t.seguimientos]),
      ),
    };
  }

  async asegurarTablasVodafone(idsAsesores: bigint[]) {
    const plantilla = await this.prisma.venta_plantilla.findFirst({
      where: { tipo: 'vodafone', activo: true },
    });
    if (!plantilla || idsAsesores.length === 0) return;
    const existentes = await this.prisma.venta_tabla.findMany({
      where: {
        id_plantilla: plantilla.id,
        activo: true,
        id_responsable: { in: idsAsesores },
      },
      select: { id_responsable: true },
    });
    const conTabla = new Set(existentes.map((t) => String(t.id_responsable)));
    const faltan = await this.prisma.usuario.findMany({
      where: {
        id: { in: idsAsesores.filter((id) => !conTabla.has(String(id))) },
      },
      select: DATOS_PERSONA,
    });
    if (faltan.length === 0) return;
    await this.prisma.venta_tabla.createMany({
      data: faltan.map((u) => ({
        id_plantilla: plantilla.id,
        id_responsable: u.id,
        nombre: `${plantilla.nombre} - ${nombreUsuario(u)}`.slice(0, 60),
      })),
    });
  }
}
