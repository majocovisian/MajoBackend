// src/equipos/equipos.controller.ts
import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Body,
  Param,
} from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator';
import { EquiposService } from './equipos.service';
import { CreateEquipoDto } from './dto/create-equipo.dto';
import { UpdateEquipoDto } from './dto/update-equipo.dto';
import { FusionarEquiposDto } from './dto/fusionar-equipos.dto';

@Controller('equipos')
@Public()
export class EquiposController {
  constructor(private readonly equiposService: EquiposService) {}

  // ─── EQUIPOS ──────────────────────────────────────────────

  @Get()
  findAll() {
    return this.equiposService.findAll();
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

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.equiposService.findOne(id);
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

  // ─── FUSIÓN ──────────────────────────────────────────────

  @Post('fusionar')
  fusionarEquipos(@Body() dto: FusionarEquiposDto) {
    return this.equiposService.fusionarEquipos(dto);
  }

  @Patch('grupos/:id')
  editarGrupoFusionado(
    @Param('id') id: string,
    @Body()
    data: {
      nombre?: string;
      agregarEquipos?: { equipoId: string; supervisorId: string }[];
      quitarEquipos?: string[];
    },
  ) {
    return this.equiposService.editarGrupoFusionado(id, data);
  }

  @Delete('grupos/:grupoId/equipos/:equipoId')
  eliminarEquipoDelGrupo(
    @Param('grupoId') grupoId: string,
    @Param('equipoId') equipoId: string,
  ) {
    return this.equiposService.eliminarEquipoDelGrupo(grupoId, equipoId);
  }

  @Delete('grupos/:id')
  eliminarGrupoFusionado(@Param('id') id: string) {
    return this.equiposService.eliminarGrupoFusionado(id);
  }
}
