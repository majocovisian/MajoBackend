import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Put,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { EditarSeguimientoDto } from './dto/bases.dto';
import { GuardarVentaFormularioDto } from './dto/venta-formulario.dto';
import { VentaFormularioService } from './venta-formulario.service';

@Controller('bases')
export class VentaFormularioController {
  constructor(private readonly service: VentaFormularioService) {}

  @Get('formulario/opciones')
  opciones(@CurrentUser() user: JwtPayload) {
    return this.service.opciones(user);
  }

  @Get('registros/:id/formulario')
  obtener(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.obtener(id, user);
  }

  @Patch('registros/:id/seguimiento')
  seguimiento(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: EditarSeguimientoDto,
  ) {
    return this.service.cambiarSeguimiento(id, dto.seguimiento, user);
  }

  @Put('registros/:id/formulario')
  guardar(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: GuardarVentaFormularioDto,
  ) {
    return this.service.guardar(id, dto, user);
  }
}
