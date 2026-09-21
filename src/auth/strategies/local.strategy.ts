/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */

import { Strategy } from 'passport-local';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthService } from '../auth.service';

@Injectable()
export class LocalStrategy extends PassportStrategy(Strategy) {
  constructor(private authService: AuthService) {
    super({
      usernameField: 'usuario',
      passwordField: 'password',
    });
  }

  async validate(usuario: string, password: string): Promise<any> {
    try {
      console.log('🔍 Validando credenciales para:', usuario);

      const user = await this.authService.validateUser(usuario, password);

      if (!user) {
        console.warn('⚠️ Credenciales inválidas para:', usuario);
        throw new UnauthorizedException('Usuario o contraseña incorrectos');
      }

      console.log('✅ Usuario autenticado correctamente:', user.usuario);
      return user;
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }

      console.error('💥 Error crítico en LocalStrategy.validate:', error);
      throw new UnauthorizedException('Error interno al validar credenciales');
    }
  }
}
