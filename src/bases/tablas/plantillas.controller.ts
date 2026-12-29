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
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../auth/interfaces/jwt-payload.interface';
import { exigirAdmin } from '../exigir-admin';
import { PlantillasService } from './plantillas.service';
import {
  ActualizarPlantillaDto,
  CrearPlantillaDto,
  CrearTablaDto,
} from './tablas.dto';

@Controller('ventas-plantillas')
export class PlantillasController {
  constructor(private readonly service: PlantillasService) {}

  @Get()
  listar(@CurrentUser() user: JwtPayload) {
    exigirAdmin(user);
    return this.service.listar();
  }

  @Post()
  crear(@CurrentUser() user: JwtPayload, @Body() dto: CrearPlantillaDto) {
    exigirAdmin(user);
    return this.service.crear(dto);
  }

  @Delete('tablas/:tabla')
  quitarTabla(
    @CurrentUser() user: JwtPayload,
    @Param('tabla', ParseIntPipe) tabla: number,
  ) {
    exigirAdmin(user);
    return this.service.quitarTabla(tabla);
  }

  @Post(':id/duplicar')
  duplicar(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    exigirAdmin(user);
    return this.service.duplicar(id);
  }

  @Patch(':id')
  actualizar(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ActualizarPlantillaDto,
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

  @Get(':id/tablas')
  tablas(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    exigirAdmin(user);
    return this.service.listarTablas(id);
  }

  @Get(':id/candidatos')
  candidatos(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    exigirAdmin(user);
    return this.service.candidatos(id);
  }

  @Post(':id/tablas')
  crearTabla(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CrearTablaDto,
  ) {
    exigirAdmin(user);
    return this.service.crearTabla(id, dto);
  }
}
