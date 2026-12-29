import { ForbiddenException } from '@nestjs/common';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';

export function exigirAdmin(user: JwtPayload) {
  if (user.rol !== 'Admin') {
    throw new ForbiddenException('Solo el administrador puede hacer esto');
  }
}
