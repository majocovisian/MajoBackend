import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator'; // ← 1. IMPORTAR ESTO
import { HorariosService } from './horarios.service';
import { CreateHorarioDto } from './dto/create-horario.dto';
import { UpdateHorarioDto } from './dto/update-horario.dto';
import { AsignarHorarioDto } from './dto/asignar-horario.dto';

@Controller('horarios')
export class HorariosController {
  constructor(private readonly service: HorariosService) {}

  @Public()
  @Get()
  listar(@Query('estado') estado?: string) {
    return this.service.findAll(estado);
  }

  // El resto de métodos se quedan igual (protegidos por el guard global)
  @Get('empleado/:idEmpleado/vigente')
  vigente(@Param('idEmpleado') id: string, @Query('fecha') fecha?: string) {
    return this.service.getHorarioVigente(
      id,
      fecha ? new Date(fecha) : undefined,
    );
  }

  @Get(':id')
  uno(@Param('id') id: string) {
    return this.service.findById(id);
  }

  @Post()
  crear(@Body() dto: CreateHorarioDto) {
    return this.service.create(dto);
  }

  @Post('asignar')
  asignar(@Body() dto: AsignarHorarioDto) {
    return this.service.asignarHorario(dto);
  }

  @Put(':id')
  editar(@Param('id') id: string, @Body() dto: UpdateHorarioDto) {
    return this.service.update(id, dto);
  }

  @Put(':id/toggle-estado')
  toggle(@Param('id') id: string) {
    return this.service.toggleEstado(id);
  }

  @Delete(':id')
  eliminar(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
