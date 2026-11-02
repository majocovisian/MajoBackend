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
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { mkdirSync } from 'fs';
import { join } from 'path';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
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

  private idDe(user: JwtPayload): string {
    return String(user.id_empleado ?? user.id);
  }

  private exigirJefe(user: JwtPayload) {
    const rol = String(user.rol ?? '').toLowerCase();
    if (!rol.includes('admin') && !rol.includes('super')) {
      throw new ForbiddenException(
        'Solo el administrador o supervisor puede realizar esta acción',
      );
    }
  }

  @Get('personas')
  async getPersonas(@CurrentUser() user: JwtPayload) {
    return this.tareasService.findPersonas(user.rol, this.idDe(user));
  }

  @Get()
  async getTareas(@CurrentUser() user: JwtPayload) {
    return this.tareasService.findAll(user.rol, this.idDe(user));
  }

  @Post()
  async crearTarea(@Body() dto: CrearTareaDto, @CurrentUser() user: JwtPayload) {
    this.exigirJefe(user);
    return this.tareasService.crear(dto);
  }

  @Put(':id')
  async editarTarea(
    @Param('id') id: string,
    @Body() dto: EditarTareaDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.tareasService.editar(id, dto, this.idDe(user), user.rol);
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
  async aprobarTarea(
    @Param('id') id: string,
    @Body() dto: ComentarioTareaDto,
    @CurrentUser() user: JwtPayload,
  ) {
    this.exigirJefe(user);
    return this.tareasService.aprobar(id, dto.comentario);
  }

  @Patch(':id/devolver')
  async devolverTarea(
    @Param('id') id: string,
    @Body() dto: ComentarioTareaDto,
    @CurrentUser() user: JwtPayload,
  ) {
    this.exigirJefe(user);
    return this.tareasService.devolver(id, dto.comentario);
  }

  @Patch(':id/cancelar')
  async cancelarTarea(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    this.exigirJefe(user);
    return this.tareasService.cancelar(id);
  }

  @Patch(':id/rehabilitar')
  async rehabilitarTarea(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    this.exigirJefe(user);
    return this.tareasService.rehabilitar(id);
  }

  @Delete(':id')
  async eliminarTarea(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    const rol = String(user.rol ?? '').toLowerCase();
    if (!rol.includes('admin') && !rol.includes('super')) {
      throw new ForbiddenException(
        'Solo el administrador o supervisor puede eliminar tareas',
      );
    }
    return this.tareasService.eliminar(id);
  }
}