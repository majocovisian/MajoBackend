import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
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

const storage = diskStorage({
  destination: './uploads/justificaciones',
  filename: (_req, file, cb) => {
    const nombreUnico = `${Date.now()}${extname(file.originalname)}`;
    cb(null, nombreUnico);
  },
});

const uploadLimits = { fileSize: 10 * 1024 * 1024 };

@Controller('justificaciones')
export class JustificacionesController {
  constructor(private readonly service: JustificacionesService) {}

  @Post()
  @UseInterceptors(FileInterceptor('archivo', { storage, limits: uploadLimits }))
  async crear(
    @Body() dto: CrearJustificacionDto,
    @UploadedFile() archivo: Express.Multer.File | undefined,
    @CurrentUser() user: { id: string; rol: string },
  ) {
    return this.service.crear(dto, archivo, user.id, user.rol);
  }

  @Get()
  async listar(
    @Query('estado') estado: string | undefined,
    @Query('id_empleado') id_empleado: string | undefined,
    @CurrentUser() user: { id: string; rol: string },
  ) {
    return this.service.listar(user.id, user.rol, { estado, id_empleado });
  }

  @Get(':id')
  async obtenerUna(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: string; rol: string },
  ) {
    return this.service.obtenerUna(String(id), user.id, user.rol);
  }

  @Patch(':id/aprobar')
  async aprobar(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ResponderJustificacionDto,
    @CurrentUser() user: { id: string; rol: string },
  ) {
    return this.service.aprobar(String(id), dto, user.id, user.rol);
  }

  @Patch(':id/rechazar')
  async rechazar(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ResponderJustificacionDto,
    @CurrentUser() user: { id: string; rol: string },
  ) {
    return this.service.rechazar(String(id), dto, user.id, user.rol);
  }

  @Delete(':id')
  async eliminar(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: string; rol: string },
  ) {
    return this.service.eliminar(String(id), user.rol);
  }
}
