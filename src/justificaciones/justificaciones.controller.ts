import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  UseInterceptors,
  UploadedFile,
  ParseIntPipe,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname } from 'path';
import { JustificacionesService } from './justificaciones.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CrearJustificacionDto } from './dto/crear-justificacion.dto';
import { ResponderJustificacionDto } from './dto/responder-justificacion.dto';

// Configuracion de Multer: guarda en uploads/justificaciones con nombre unico basado en timestamp
const storage = diskStorage({
  destination: './uploads/justificaciones',
  filename: (_req, file, cb) => {
    const nombreUnico = `${Date.now()}${extname(file.originalname)}`;
    cb(null, nombreUnico);
  },
});

@Controller('justificaciones')
export class JustificacionesController {
  constructor(private readonly service: JustificacionesService) {}

  // Crea justificacion (multipart/form-data: campos + 1 archivo opcional "archivo")
  @Post()
  @UseInterceptors(FileInterceptor('archivo', { storage }))
  async crear(
    @Body() dto: CrearJustificacionDto,
    @UploadedFile() archivo: Express.Multer.File | undefined,
    @CurrentUser() user: { id: string; rol: string },
  ) {
    return this.service.crear(dto, archivo, user.id, user.rol);
  }

  // Lista: Admin todas, Supervisor solo las suyas. Filtros opcionales por query
  @Get()
  async listar(
    @Query('estado') estado: string | undefined,
    @Query('id_empleado') id_empleado: string | undefined,
    @CurrentUser() user: { id: string; rol: string },
  ) {
    return this.service.listar(user.id, user.rol, { estado, id_empleado });
  }

  // Detalle de una justificacion
  @Get(':id')
  async obtenerUna(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: string; rol: string },
  ) {
    return this.service.obtenerUna(String(id), user.id, user.rol);
  }

  // Aprueba (solo Admin)
  @Patch(':id/aprobar')
  async aprobar(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ResponderJustificacionDto,
    @CurrentUser() user: { id: string; rol: string },
  ) {
    return this.service.aprobar(String(id), dto, user.id, user.rol);
  }

  // Rechaza (solo Admin)
  @Patch(':id/rechazar')
  async rechazar(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ResponderJustificacionDto,
    @CurrentUser() user: { id: string; rol: string },
  ) {
    return this.service.rechazar(String(id), dto, user.id, user.rol);
  }
}
