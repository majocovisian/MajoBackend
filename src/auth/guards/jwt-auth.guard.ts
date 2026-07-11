/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */

// src/auth/guards/jwt-auth.guard.ts
import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import type { Request } from 'express'; // ← IMPORTAR TIPO DE REQUEST
import type { Observable } from 'rxjs';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') implements CanActivate {
  constructor(private reflector: Reflector) {
    super();
  }

  canActivate(
    context: ExecutionContext,
  ): boolean | Promise<boolean> | Observable<boolean> {
    const request = context.switchToHttp().getRequest<Request>();

    // 1. Verificar si la ruta es pública (@Public())
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    // 2. CRÍTICO: Si no hay header Authorization, intentar leer de cookie
    // Esto permite que Server Components de Next.js autenticen vía cookie
    if (!request.headers.authorization && request.cookies?.token) {
      request.headers.authorization = `Bearer ${request.cookies.token}`;
    }

    // 3. Ejecutar validación JWT estándar de Passport
    return super.canActivate(context);
  }
}
