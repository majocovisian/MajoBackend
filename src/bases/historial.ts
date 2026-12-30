import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { ipActual } from '../core/common/utils/ip-actual';
import { nombreUsuario } from './nombre-usuario';
import { persona } from './tablas/accesos.service';

export const textoCambio = (
  campo: string,
  antes?: string | null,
  despues?: string | null,
) => `${campo}: ${antes || '—'} → ${despues || '—'}`;

export const autoria = (user: JwtPayload) => ({
  id_usuario: BigInt(user.id),
  ip: ipActual(),
});

type Entrada = {
  id: bigint;
  texto: string;
  creado_en: Date;
  ip: string | null;
  usuario:
    | (Parameters<typeof nombreUsuario>[0] & Parameters<typeof persona>[0])
    | null;
};

export function aHistorial(e: Entrada, user: JwtPayload) {
  const autor = e.usuario && persona(e.usuario);
  return {
    id: Number(e.id),
    texto: e.texto,
    creado_en: e.creado_en,
    autor: e.usuario ? nombreUsuario(e.usuario) : 'Autor no registrado',
    rol: autor ? (autor.cargo ?? autor.rol) : null,
    ...(user.rol === 'Admin' ? { ip: e.ip } : {}),
  };
}
