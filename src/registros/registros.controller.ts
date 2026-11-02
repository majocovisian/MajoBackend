import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  ForbiddenException,
} from '@nestjs/common';
import { Public } from '../auth/decorators/public.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { RegistrosService } from './registros.service';

@Controller('auth')
export class RegistrosController {
  constructor(private readonly service: RegistrosService) {}

  private exigirAdminOSupervisor(user: JwtPayload) {
    const rol = String(user.rol ?? '').toLowerCase();
    if (!rol.includes('admin') && !rol.includes('super')) {
      throw new ForbiddenException('No tienes permiso para esta acción');
    }
  }

  @Public()
  @Post('registro')
  registrar(@Body() dto: any) {
    return this.service.registrar(dto);
  }

  @Get('codigo-registro')
  codigo(@CurrentUser() user: JwtPayload) {
    this.exigirAdminOSupervisor(user);
    return this.service.codigoVigente();
  }

  @Post('codigo-registro/generar')
  generar(@CurrentUser() user: JwtPayload, @Body() body: any) {
    this.exigirAdminOSupervisor(user);
    return this.service.generarHoy(body?.generadoPor);
  }

  @Get('solicitudes')
  solicitudes(@CurrentUser() user: JwtPayload) {
    this.exigirAdminOSupervisor(user);
    return this.service.solicitudes();
  }

  @Post('solicitudes/:id/aprobar')
  aprobar(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    this.exigirAdminOSupervisor(user);
    return this.service.aprobar(id);
  }

  @Post('solicitudes/:id/rechazar')
  rechazar(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() body: any,
  ) {
    this.exigirAdminOSupervisor(user);
    return this.service.rechazar(id, body?.motivo);
  }

  @Delete('solicitudes/:id')
  borrar(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    this.exigirAdminOSupervisor(user);
    return this.service.borrarUsuario(id);
  }

  @Public()
  @Get('check-email')
  checkEmail(@Query('email') email: string) {
    return this.service.checkEmail(email || '');
  }
}
