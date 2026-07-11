/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */

// src/auth/strategies/local.strategy.ts
import { Strategy } from 'passport-local';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthService } from '../auth.service';

@Injectable()
export class LocalStrategy extends PassportStrategy(Strategy) {
  constructor(private authService: AuthService) {
    // CORRECCIÓN CRÍTICA: Configurar campos exactos de tu BD
    super({
      usernameField: 'usuario', // Coincide con el campo en tu tabla usuario
      passwordField: 'password', // Coincide con el campo en tu tabla usuario
    });
  }

  // CORRECCIÓN CRÍTICA: try/catch + delegación segura al servicio
  async validate(usuario: string, password: string): Promise<any> {
    try {
      console.log('🔍 Validando credenciales para:', usuario);

      // Delegar validación completa al AuthService
      const user = await this.authService.validateUser(usuario, password);

      if (!user) {
        console.warn('⚠️ Credenciales inválidas para:', usuario);
        throw new UnauthorizedException('Usuario o contraseña incorrectos');
      }

      console.log('✅ Usuario autenticado correctamente:', user.usuario);
      return user; // Passport adjuntará esto a request.user
    } catch (error) {
      // Si es UnauthorizedException, relanzarla tal cual
      if (error instanceof UnauthorizedException) {
        throw error;
      }

      // Para otros errores (BD, red, etc.), loguear y lanzar genérico
      console.error('💥 Error crítico en LocalStrategy.validate:', error);
      throw new UnauthorizedException('Error interno al validar credenciales');
    }
  }
}
