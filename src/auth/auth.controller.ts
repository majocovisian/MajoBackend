import { Controller, Post, Get, UseGuards, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { CurrentUser } from './decorators/current-user.decorator';
import type { JwtPayload } from './interfaces/jwt-payload.interface';
import { LocalAuthGuard } from './guards/local-auth.guard';
import { Public } from './decorators/public.decorator';

@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) { }

  private opcionesCookie() {
    const isProduction = process.env.NODE_ENV === 'production';
    return {
      httpOnly: true,
      secure: isProduction,
      sameSite: isProduction ? ('none' as const) : ('lax' as const),
      path: '/',
    };
  }

  @Public()
  @UseGuards(LocalAuthGuard)
  @Post('login')
  async login(
    @Req() req: Request & { user: JwtPayload },
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = this.authService.login(req.user);

    res.cookie('token', result.access_token, {
      ...this.opcionesCookie(),
      maxAge: 8 * 60 * 60 * 1000,
    });

    return result;
  }

  @Get('me')
  async getProfile(
    @CurrentUser() user: JwtPayload,
    @Res({ passthrough: true }) res: Response,
  ) {
    const fullProfile = await this.authService.getFullProfile(user.id);
    const rolActual = fullProfile.rol ?? user.rol;
    const cargoActual = fullProfile.cargo ?? null;

    let accessToken: string | undefined;
    if (rolActual !== user.rol || cargoActual !== (user.cargo ?? null)) {
      accessToken = this.authService.login({
        ...user,
        rol: rolActual,
        cargo: cargoActual,
      }).access_token;
      res.cookie('token', accessToken, {
        ...this.opcionesCookie(),
        maxAge: 8 * 60 * 60 * 1000,
      });
    }

    return {
      id: user.id,
      usuario: user.usuario,
      rol: rolActual,
      access_token: accessToken,
      id_empleado: user.id_empleado,
      nombres: fullProfile.nombres,
      apellidos: fullProfile.apellidos,
      url_foto_perfil: fullProfile.photoUrl,
      cargo: fullProfile.cargo,
      permiso_chat_admin: fullProfile.permiso_chat_admin,
      es_admin_chat: fullProfile.es_admin_chat,
    };
  }

  @Post('logout')
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie('token', this.opcionesCookie());

    return { message: 'Sesión cerrada correctamente' };
  }
}