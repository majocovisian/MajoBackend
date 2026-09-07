// src/features/documentos/controllers/documentos.controller.ts
import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  UseGuards,
  Query,
  UploadedFile,
  UseInterceptors,
  Res,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { mkdirSync } from 'fs';
import { join } from 'path';
import type { Response } from 'express';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { CurrentUser } from 'src/auth/decorators/current-user.decorator';
import type { JwtPayload } from 'src/auth/interfaces/jwt-payload.interface';
import { DocumentosService } from 'src/documentos/documentos.service';
import { CrearDocumentoDto } from 'src/documentos/dto/crear-documento.dto';


@Controller('documentos')
@UseGuards(JwtAuthGuard)
export class DocumentosController {
  constructor(private readonly documentosService: DocumentosService) {}

  @Get()
  listar(@CurrentUser() user: JwtPayload, @Query('supervisorId') supervisorId?: string) {
    return this.documentosService.listarDocumentos(user, supervisorId);
  }

  @Get('empleado/:id')
  listarPorEmpleado(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.documentosService.listarPorEmpleado(user, BigInt(id));
  }

  @Get('descargar-zip')
  async descargarZip(
    @CurrentUser() user: JwtPayload,
    @Query('empleadoId') empleadoId: string | undefined,
    @Res() res: Response,
  ) {
    const zip = await this.documentosService.crearZip(user, empleadoId);
    res.set({
      'Content-Type': 'application/zip',
      'Content-Disposition': 'attachment; filename="DOCUMENTOS_MAJO.zip"',
    });
    res.send(zip);
  }

  @UseInterceptors(FileInterceptor('archivo', {
    storage: diskStorage({
      destination: (_req, _file, cb) => {
        const destination = join(process.cwd(), 'uploads', 'documentos');
        mkdirSync(destination, { recursive: true });
        cb(null, destination);
      },
      filename: (_req, file, cb) => {
        const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
        cb(null, `${Date.now()}-${safeName}`);
      },
    }),
    limits: { fileSize: 10 * 1024 * 1024 },
  }))
  @Post()
  crear(@CurrentUser() user: JwtPayload, @Body() dto: CrearDocumentoDto, @UploadedFile() archivo?: Express.Multer.File) {
    return this.documentosService.crearDocumento(user, dto, archivo);
  }

  @Delete(':id')
  eliminar(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.documentosService.eliminarDocumento(user, BigInt(id));
  }
}
