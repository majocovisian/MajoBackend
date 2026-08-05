// src/usuarios/usuarios.controller.ts
import {
  Controller,
  Get,
  Patch,
  Param,
  Body,
  Post,
  UploadedFile,
  UseInterceptors,
  ParseIntPipe,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import { Public } from '../common/decorators/public.decorator';
import { UsuariosService } from './usuarios.service';
import { UpdateUsuarioDto } from './dto/update-usuario.dto';

// Configuración de almacenamiento de Multer
const storage = diskStorage({
  destination: join(process.cwd(), 'uploads', 'empleados'),
  filename: (_req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const ext = extname(file.originalname);
    cb(null, `empleado_${uniqueSuffix}${ext}`);
  },
});

function fileFilter(_req: any, file: any, cb: any) {
  if (!file.originalname.match(/\.(jpg|jpeg|png|webp)$/i)) {
    return cb(
      new BadRequestException('Solo se permiten imágenes JPG, PNG o WEBP'),
      false,
    );
  }
  cb(null, true);
}

@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly usuariosService: UsuariosService) {}

  /**
   * ✅ PÚBLICA: Vale completo de usuario
   * GET /api/usuarios/:id
   */
  @Public()
  @Get(':id')
  async getValeUsuario(@Param('id', ParseIntPipe) id: number) {
    const vale = await this.usuariosService.getValeUsuario(id);
    if (!vale) {
      throw new NotFoundException(`Usuario con ID ${id} no encontrado`);
    }
    return vale;
  }

  /**
   * ✅ PÚBLICA: Editar datos personales del usuario
   * PATCH /api/usuarios/:id
   */
  @Public()
  @Patch(':id')
  async updateUsuario(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateUsuarioDto,
  ) {
    const updated = await this.usuariosService.updateUsuario(id, dto);
    if (!updated) {
      throw new NotFoundException(`Usuario con ID ${id} no encontrado`);
    }
    return updated;
  }

  /**
   * ✅ PÚBLICA: Subir foto de perfil
   * POST /api/usuarios/:id/foto
   */
  @Public()
  @Post(':id/foto')
  @UseInterceptors(
    FileInterceptor('foto', {
      storage,
      fileFilter,
      limits: { fileSize: 5 * 1024 * 1024 }, // 5MB max
    }),
  )
  async uploadFoto(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('No se recibió ningún archivo');
    }

    const urlFoto = `/uploads/empleados/${file.filename}`;
    const updated = await this.usuariosService.updateUsuario(id, {
      url_foto_perfil: urlFoto,
    });

    if (!updated) {
      throw new NotFoundException(`Usuario con ID ${id} no encontrado`);
    }

    return {
      message: 'Foto actualizada correctamente',
      url_foto_perfil: urlFoto,
      usuario: updated,
    };
  }

  /**
   * ✅ PÚBLICA: Lista supervisores activos
   * GET /api/usuarios/supervisores
   */
  @Public()
  @Get('supervisores')
  getSupervisores() {
    return this.usuariosService.getSupervisores();
  }

  /**
   * ✅ PÚBLICA: Lista empleados disponibles
   * GET /api/usuarios/empleados/disponibles
   */
  @Public()
  @Get('empleados/disponibles')
  getEmpleadosDisponibles() {
    return this.usuariosService.getEmpleadosDisponibles();
  }

  /**
   * ✅ PÚBLICA: Lista todos los roles
   * GET /api/usuarios/roles
   */
  @Public()
  @Get('roles')
  getRoles() {
    return this.usuariosService.getRoles();
  }
}
