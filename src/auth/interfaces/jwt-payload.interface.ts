// src/auth/interfaces/jwt-payload.interface.ts
export interface JwtPayload {
  id: number;
  usuario: string;
  rol: string;
  id_empleado: number;
  cargo?: string | null;
}
