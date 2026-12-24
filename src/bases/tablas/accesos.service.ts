import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { JwtPayload } from '../../auth/interfaces/jwt-payload.interface';
import { PrismaService } from '../../core/prisma/prisma.service';
import { esCargoAsesor } from '../cargos';

export const NIVELES = ['ninguno', 'ver', 'editar'] as const;
export type Nivel = (typeof NIVELES)[number];

type Persona = { rol: string; cargo?: string | null };

const alcanza = (nivel: Nivel, minimo: Nivel) =>
  NIVELES.indexOf(nivel) >= NIVELES.indexOf(minimo);

/** Vodafone reparte clientes entre asesores: solo ellos y sus supervisores pueden usarla. Las demás se abren a cualquiera. */
export function puedeUsarTabla(tipo: string, { rol, cargo }: Persona) {
  if (tipo !== 'vodafone' || rol === 'Supervisor') return true;
  return rol === 'Empleado' && esCargoAsesor(cargo);
}

export function nivelEfectivo(
  tipo: string,
  persona: Persona,
  guardado?: string,
): Nivel {
  if (persona.rol === 'Admin') return 'editar';
  if (!puedeUsarTabla(tipo, persona)) return 'ninguno';
  if (guardado) return guardado as Nivel;
  return tipo === 'vodafone' ? 'editar' : 'ninguno';
}

@Injectable()
export class AccesosService {
  constructor(private readonly prisma: PrismaService) {}

  async tablasDe(user: JwtPayload) {
    const tablas = await this.prisma.venta_tabla.findMany({
      where: { activo: true },
      orderBy: [{ orden: 'asc' }, { id: 'asc' }],
      include: { permisos: { where: { id_usuario: BigInt(user.id) } } },
    });
    return tablas
      .map(({ permisos, ...tabla }) => ({
        ...tabla,
        nivel: nivelEfectivo(tabla.tipo, user, permisos[0]?.nivel),
      }))
      .filter((t) => t.nivel !== 'ninguno');
  }

  async exigirTabla(id: number, user: JwtPayload, minimo: Nivel) {
    const tabla = (await this.tablasDe(user)).find(
      (t) => Number(t.id) === id && t.tipo !== 'vodafone',
    );
    if (!tabla) throw new NotFoundException('Tabla no encontrada');
    if (!alcanza(tabla.nivel, minimo)) {
      throw new ForbiddenException('Solo tienes permiso para ver esta tabla');
    }
    return tabla;
  }

  async exigirVodafone(user: JwtPayload, minimo: Nivel) {
    if (user.rol === 'Admin') return;
    const permiso = await this.prisma.venta_tabla_permiso.findFirst({
      where: { id_usuario: BigInt(user.id), tabla: { tipo: 'vodafone' } },
      select: { nivel: true },
    });
    if (!alcanza(nivelEfectivo('vodafone', user, permiso?.nivel), minimo)) {
      throw new ForbiddenException(
        minimo === 'editar'
          ? 'No tienes permiso para editar la tabla Vodafone'
          : 'No tienes acceso a la tabla Vodafone',
      );
    }
  }
}
