// src/equipos/equipos.controller.ts
import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
} from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator'; // Ajusta la ruta si es diferente
import { EquiposService } from './equipos.service';
import { CreateEquipoDto } from './dto/create-equipo.dto';
import { UpdateEquipoDto } from './dto/update-equipo.dto';
import { FusionarEquiposDto } from './dto/fusionar-equipos.dto';

@Controller('equipos')
@Public() // Temporal para desarrollo
export class EquiposController {
  constructor(private readonly equiposService: EquiposService) {}

  @Get()
  findAll() {
    return this.equiposService.findAll();
  }

  @Post()
  create(@Body() dto: CreateEquipoDto) {
    return this.equiposService.create(dto);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() dto: UpdateEquipoDto) {
    return this.equiposService.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.equiposService.remove(id);
  }

  @Get('supervisores')
  getSupervisores() {
    return this.equiposService.getSupervisores();
  }

  @Get('campanias')
  getCampanias() {
    return this.equiposService.getCampanias();
  }

  @Get('empleados/disponibles')
  getEmpleadosDisponibles() {
    return this.equiposService.getEmpleadosDisponibles();
  }

  @Get('grupos')
  getGruposFusionados() {
    return this.equiposService.getGruposFusionados();
  }

  @Post('fusionar')
  fusionarEquipos(@Body() dto: FusionarEquiposDto) {
    return this.equiposService.fusionarEquipos(dto);
  }

  @Delete('grupos/:id')
  eliminarGrupoFusionado(@Param('id') id: string) {
    return this.equiposService.eliminarGrupoFusionado(id);
  }
}
