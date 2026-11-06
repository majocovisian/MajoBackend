import { ExtractJwt, Strategy } from 'passport-jwt';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(configService: ConfigService) {
    const secret = configService.get<string>('JWT_SECRET');

    if (!secret) {
      throw new Error(
        'JWT_SECRET no está definido en las variables de entorno',
      );
    }

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  validate(payload: any) {
    if (!payload || !payload.id || !payload.usuario) {
      throw new UnauthorizedException('Error al validar token');
    }

    return {
      id: Number(payload.id),
      usuario: String(payload.usuario),
      rol: String(payload.rol),
      id_empleado: Number(payload.id_empleado),
      cargo: payload.cargo ? String(payload.cargo) : null,
    };
  }
}
