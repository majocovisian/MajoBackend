import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { TareasService } from './tareas.service';
import { CrearTareaDto } from './dto/crear-tarea.dto';
import { EntregarTareaDto, ComentarioTareaDto } from './dto/actualizar-tarea.dto';

@Controller('tareas')
export class TareasController {
  constructor(private readonly tareasService: TareasService) {}

  // IMPORTANTE: /tareas/personas DEBE ir ANTES de /tareas (@Get())
  @Get('personas')
  async getPersonas(
    @Query('role') role: string,
    @Query('userId') userId?: string,
  ) {
    return this.tareasService.findPersonas(role, userId);
  }

  @Get()
  async getTareas(
    @Query('role') role: string,
    @Query('userId') userId?: string,
  ) {
    return this.tareasService.findAll(role, userId);
  }

  @Post()
  async crearTarea(@Body() dto: CrearTareaDto) {
    return this.tareasService.crear(dto);
  }

  @Patch(':id/iniciar')
  async iniciarTarea(@Param('id') id: string) {
    return this.tareasService.iniciar(id);
  }

  @Patch(':id/entregar')
  async entregarTarea(
    @Param('id') id: string,
    @Body() dto: EntregarTareaDto,
  ) {
    return this.tareasService.entregar(id, dto);
  }

  @Patch(':id/aprobar')
  async aprobarTarea(
    @Param('id') id: string,
    @Body() dto: ComentarioTareaDto,
  ) {
    return this.tareasService.aprobar(id, dto.comentario);
  }

  @Patch(':id/devolver')
  async devolverTarea(
    @Param('id') id: string,
    @Body() dto: ComentarioTareaDto,
  ) {
    return this.tareasService.devolver(id, dto.comentario);
  }

  @Patch(':id/cancelar')
  async cancelarTarea(@Param('id') id: string) {
    return this.tareasService.cancelar(id);
  }

  @Delete(':id')
  async eliminarTarea(@Param('id') id: string) {
    return this.tareasService.eliminar(id);
  }
}