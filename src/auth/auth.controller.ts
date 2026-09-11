import { Controller, Post, Get, UseGuards, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import { AuthService } from './auth.service';
import { CurrentUser } from './decorators/current-user.decorator';
import type { JwtPayload } from './interfaces/jwt-payload.interface';
import { LocalAuthGuard } from './guards/local-auth.guard';
import { Public } from '../common/decorators/public.decorator';
import type { Request } from 'express';

@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) { }

  @Public()
  @UseGuards(LocalAuthGuard)
  @Post('login')
  async login(
    @Req() req: Request & { user: JwtPayload },
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = this.authService.login(req.user);

    // ✅ DETECTAR ENTORNO AUTOMÁTICAMENTE
    const isProduction = process.env.NODE_ENV === 'production';

    res.cookie('token', result.access_token, {
      httpOnly: true,
      secure: isProduction, // ✅ true en HTTPS (producción), false en HTTP (localhost)
      sameSite: isProduction ? 'none' : 'lax', // ✅ 'none' permite cookies entre subdominios en producción
      maxAge: 8 * 60 * 60 * 1000, // 8 horas (igual que el JWT)
      path: '/',
    });

    return result;
  }

  @Get('me')
  async getProfile(@CurrentUser() user: JwtPayload) {
    const fullProfile = await this.authService.getFullProfile(user.id);

    return {
      id: user.id,
      usuario: user.usuario,
      rol: user.rol,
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
    const isProduction = process.env.NODE_ENV === 'production';

    res.clearCookie('token', {
      httpOnly: true,
      secure: isProduction,
      sameSite: isProduction ? 'none' : 'lax',
      path: '/',
    });

    return { message: 'Sesión cerrada correctamente' };
  }
}