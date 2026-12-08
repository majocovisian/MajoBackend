import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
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

  @Get('asignaciones')
  asignaciones() {
    return this.service.listarAsignaciones();
  }

  @Get('cambios')
  cambios(
    @Query('fecha') fecha?: string,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
    @Query('id_empleado') id_empleado?: string,
    @Query('tipo') tipo?: string,
  ) {
    return this.service.cambios({ fecha, desde, hasta, id_empleado, tipo });
  }

  @Get('empleado/:idEmpleado/vigente')
  vigente(@Param('idEmpleado') id: string, @Query('fecha') fecha?: string) {
    return this.service.getHorarioVigente(
      id,
      fecha ? new Date(fecha) : undefined,
    );
  }

  @Get(':id/historial')
  historial(@Param('id') id: string) {
    return this.service.historial(id);
  }

  @Get(':id')
  uno(@Param('id') id: string) {
    return this.service.findById(id);
  }

  @Post()
  crear(@Body() dto: CreateHorarioDto, @CurrentUser() user: { id: string }) {
    return this.service.create(dto, BigInt(user.id));
  }

  @Post('asignar')
  asignar(
    @Body() dto: AsignarHorarioDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.service.asignarHorario(dto, BigInt(user.id));
  }

  @Put(':id')
  editar(
    @Param('id') id: string,
    @Body() dto: UpdateHorarioDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.service.update(id, dto, BigInt(user.id));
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
