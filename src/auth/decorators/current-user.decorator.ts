/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-call */

// src/auth/decorators/current-user.decorator.ts
import {
  createParamDecorator,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import type { JwtPayload } from '../interfaces/jwt-payload.interface';

// Interfaz local para tipar el request de forma segura SIN usar 'any'
interface RequestWithUser {
  user?: JwtPayload;
}

export const CurrentUser = createParamDecorator(
  (data: unknown, ctx: ExecutionContext): JwtPayload => {
    // Tipado explícito: getRequest ahora retorna RequestWithUser
    const request = ctx.switchToHttp().getRequest<RequestWithUser>();

    // Validación crítica: si user no existe o es undefined, lanzar 401 claro
    if (!request.user) {
      throw new UnauthorizedException('Usuario no autenticado en request');
    }

    // TypeScript sabe que request.user es JwtPayload | undefined
    // Como ya validamos arriba, esto es seguro y cumple con no-unsafe-return
    return request.user;
  },
);
