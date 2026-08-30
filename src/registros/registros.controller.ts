import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Public } from '../common/decorators/public.decorator';
import { RegistrosService } from './registros.service';

@Controller('auth')
export class RegistrosController {
  constructor(private readonly service: RegistrosService) {}

  @Public()
  @Post('registro')
  registrar(@Body() dto: any) {
    return this.service.registrar(dto);
  }

  @UseGuards(JwtAuthGuard)
  @Get('codigo-registro')
  codigo() {
    return this.service.codigoVigente();
  }

  @UseGuards(JwtAuthGuard)
  @Post('codigo-registro/generar')
  generar(@Body() body: any) {
    return this.service.generarHoy(body?.generadoPor);
  }

  @UseGuards(JwtAuthGuard)
  @Get('solicitudes')
  solicitudes() {
    return this.service.solicitudes();
  }

  @UseGuards(JwtAuthGuard)
  @Post('solicitudes/:id/aprobar')
  aprobar(@Param('id') id: string) {
    return this.service.aprobar(id);
  }

  @UseGuards(JwtAuthGuard)
  @Post('solicitudes/:id/rechazar')
  rechazar(@Param('id') id: string, @Body() body: any) {
    return this.service.rechazar(id, body?.motivo);
  }

  @UseGuards(JwtAuthGuard)
  @Delete('solicitudes/:id')
  borrar(@Param('id') id: string) {
    return this.service.borrarUsuario(id);
  }

  @Public()
  @Get('check-email')
  checkEmail(@Query('email') email: string) {
    return this.service.checkEmail(email || '');
  }
}
