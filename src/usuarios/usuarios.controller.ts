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
  ForbiddenException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { UsuariosService } from './usuarios.service';
import { UpdateUsuarioDto } from './dto/update-usuario.dto';

const storage = diskStorage({
  destination: join(process.cwd(), 'uploads', 'empleados'),
  filename: (_req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const ext = extname(file.originalname);
    cb(null, `empleado_${uniqueSuffix}${ext}`);
  },
});

function fileFilter(_req: any, file: any, cb: any) {
  if (!file.originalname.match(/\.(jpg|jpeg|png|webp|jfif)$/i)) {
    return cb(
      new BadRequestException(
        'Solo se permiten imágenes JPG, JPEG, PNG, WEBP o JFIF',
      ),
      false,
    );
  }
  cb(null, true);
}

@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly usuariosService: UsuariosService) {}

  private exigirPropioOAdmin(user: JwtPayload, id: number) {
    const esAdmin = String(user.rol ?? '').toLowerCase().includes('admin');
    if (!esAdmin && Number(user.id_empleado) !== id && Number(user.id) !== id) {
      throw new ForbiddenException('No puedes acceder a este usuario');
    }
  }

  @Get('supervisores')
  getSupervisores() {
    return this.usuariosService.getSupervisores();
  }

  @Get('empleados/disponibles')
  getEmpleadosDisponibles() {
    return this.usuariosService.getEmpleadosDisponibles();
  }

  @Get('roles')
  getRoles() {
    return this.usuariosService.getRoles();
  }

  @Get('nacionalidades')
  getNacionalidades() {
    return this.usuariosService.getNacionalidades();
  }

  @Get('distritos')
  getDistritos() {
    return this.usuariosService.getDistritos();
  }

  @Get('bancos')
  getBancos() {
    return this.usuariosService.getBancos();
  }

  @Get('ciclos')
  getCiclos() {
    return this.usuariosService.getCiclos();
  }

  @Get('todos-empleados')
  getAllEmpleadosParaReportes() {
    return this.usuariosService.getAllEmpleadosParaReportes();
  }

  @Get(':id')
  async getValeUsuario(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    this.exigirPropioOAdmin(user, id);
    const vale = await this.usuariosService.getValeUsuario(id);
    if (!vale) {
      throw new NotFoundException(`Usuario con ID ${id} no encontrado`);
    }
    return vale;
  }

  @Patch(':id')
  async updateUsuario(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateUsuarioDto,
    @CurrentUser() user: JwtPayload,
  ) {
    this.exigirPropioOAdmin(user, id);
    const updated = await this.usuariosService.updateUsuario(
      id,
      dto,
      BigInt(user.id_empleado ?? user.id),
    );
    if (!updated) {
      throw new NotFoundException(`Usuario con ID ${id} no encontrado`);
    }
    return updated;
  }

  @Post(':id/foto')
  @UseInterceptors(
    FileInterceptor('foto', {
      storage,
      fileFilter,
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  async uploadFoto(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: JwtPayload,
  ) {
    this.exigirPropioOAdmin(user, id);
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
}
