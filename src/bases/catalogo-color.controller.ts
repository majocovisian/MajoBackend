import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import {
  CatalogoColorService,
  EstadosService,
  SeguimientosService,
} from './catalogo-color.service';
import {
  ActualizarEstadoDto,
  CrearEstadoDto,
  OrdenEstadosDto,
} from './dto/bases.dto';
import { exigirAdmin } from './exigir-admin';

abstract class CatalogoColorController {
  protected constructor(private readonly service: CatalogoColorService) {}

  @Get()
  activos() {
    return this.service.activos();
  }

  @Get('catalogo')
  catalogo(@CurrentUser() user: JwtPayload) {
    exigirAdmin(user);
    return this.service.catalogo();
  }

  @Post()
  crear(@CurrentUser() user: JwtPayload, @Body() dto: CrearEstadoDto) {
    exigirAdmin(user);
    return this.service.crear(dto.nombre, dto.color);
  }

  @Patch('orden')
  ordenar(@CurrentUser() user: JwtPayload, @Body() dto: OrdenEstadosDto) {
    exigirAdmin(user);
    return this.service.ordenar(dto.ids);
  }

  @Patch(':id')
  actualizar(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ActualizarEstadoDto,
  ) {
    exigirAdmin(user);
    return this.service.actualizar(id, dto);
  }

  @Delete(':id')
  eliminar(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    exigirAdmin(user);
    return this.service.eliminar(id);
  }
}

@Controller('bases/estados')
export class EstadosController extends CatalogoColorController {
  constructor(service: EstadosService) {
    super(service);
  }
}

@Controller('bases/seguimientos')
export class SeguimientosController extends CatalogoColorController {
  constructor(service: SeguimientosService) {
    super(service);
  }
}
