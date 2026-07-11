/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */

// src/auth/strategies/jwt.strategy.ts
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private configService: ConfigService) {
    // CORRECCIÓN CRÍTICA: Garantizar string válido para secretOrKey
    const secret = configService.get<string>('JWT_SECRET');

    if (!secret) {
      throw new Error(
        'JWT_SECRET no está definido en las variables de entorno',
      );
    }

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret, // Ahora es 100% string, sin undefined
    });
  }

  // CORRECCIÓN CRÍTICA: try/catch + retorno explícito seguro
  validate(payload: any) {
    try {
      console.log('🔥 JWT Payload recibido:', JSON.stringify(payload));

      // Validación defensiva extrema
      if (!payload || !payload.id || !payload.usuario) {
        console.error('❌ Payload inválido o incompleto:', payload);
        throw new UnauthorizedException('Token inválido o incompleto');
      }

      // Reconstrucción manual PLANA para eliminar BigInts/Proxies de Prisma 7
      // Esto garantiza que lo que retorna es un objeto JS nativo compatible con JSON
      const safePayload = {
        id: Number(payload.id),
        usuario: String(payload.usuario),
        rol: String(payload.rol),
        id_empleado: Number(payload.id_empleado),
      };

      console.log('✅ Safe Payload retornado:', JSON.stringify(safePayload));
      return safePayload;
    } catch (error) {
      // Si algo falla dentro de validate, lanzar error claro en lugar de retornar null
      console.error('💥 Error crítico en JwtStrategy.validate:', error);
      throw new UnauthorizedException('Error al validar token');
    }
  }
}
