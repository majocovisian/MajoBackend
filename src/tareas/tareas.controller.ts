import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { mkdirSync } from 'fs';
import { join } from 'path';
import { TareasService } from './tareas.service';
import { CrearTareaDto } from './dto/crear-tarea.dto';
import { EditarTareaDto } from './dto/editar-tarea.dto';
import {
  EntregarTareaDto,
  ComentarioTareaDto,
} from './dto/actualizar-tarea.dto';

@Controller('tareas')
export class TareasController {
  constructor(private readonly tareasService: TareasService) { }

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

  @Put(':id')
  async editarTarea(
    @Param('id') id: string,
    @Body() dto: EditarTareaDto,
    @Query('userId') userId: string,
    @Query('role') role: string,
  ) {
    return this.tareasService.editar(id, dto, userId, role);
  }

  @Patch(':id/iniciar')
  async iniciarTarea(@Param('id') id: string) {
    return this.tareasService.iniciar(id);
  }

  @Patch(':id/entregar')
  @UseInterceptors(
    FileInterceptor('archivo', {
      storage: diskStorage({
        destination: (req, _file, cb) => {
          const idTarea = String(req.params.id);
          const dir = join(process.cwd(), 'uploads', 'tareas', idTarea);
          mkdirSync(dir, { recursive: true });
          cb(null, dir);
        },
        filename: (_req, file, cb) => {
          const seguro = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
          cb(null, `${Date.now()}_${seguro}`);
        },
      }),
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  async entregarTarea(
    @Param('id') id: string,
    @Body() dto: EntregarTareaDto,
    @UploadedFile() archivo?: any,
  ) {
    const evidencia = archivo
      ? {
        nombre: archivo.originalname,
        ruta: `/uploads/tareas/${id}/${archivo.filename}`,
        peso: archivo.size,
      }
      : undefined;
    return this.tareasService.entregar(id, dto, evidencia);
  }

  @Patch(':id/aprobar')
  async aprobarTarea(@Param('id') id: string, @Body() dto: ComentarioTareaDto) {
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

  @Patch(':id/rehabilitar')
  async rehabilitarTarea(@Param('id') id: string) {
    return this.tareasService.rehabilitar(id);
  }

  @Delete(':id')
  async eliminarTarea(
    @Param('id') id: string,
    @Query('role') role: string,
  ) {
    const rol = String(role ?? '').toLowerCase();
    if (!rol.includes('admin') && !rol.includes('super')) {
      throw new ForbiddenException(
        'Solo el administrador o supervisor puede eliminar tareas',
      );
    }
    return this.tareasService.eliminar(id);
  }
}