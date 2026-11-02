import { Strategy } from 'passport-local';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { AuthService } from '../auth.service';

@Injectable()
export class LocalStrategy extends PassportStrategy(Strategy) {
  private readonly logger = new Logger(LocalStrategy.name);

  constructor(private authService: AuthService) {
    super({
      usernameField: 'usuario',
      passwordField: 'password',
    });
  }

  async validate(usuario: string, password: string): Promise<any> {
    try {
      this.logger.log(`Validando credenciales para: ${usuario}`);

      const user = await this.authService.validateUser(usuario, password);

      if (!user) {
        this.logger.warn(`Credenciales inválidas para: ${usuario}`);
        throw new UnauthorizedException('Usuario o contraseña incorrectos');
      }

      this.logger.log(`Usuario autenticado correctamente: ${user.usuario}`);
      return user;
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }

      this.logger.error('Error crítico en LocalStrategy.validate', error);
      throw new UnauthorizedException('Error interno al validar credenciales');
    }
  }
}
