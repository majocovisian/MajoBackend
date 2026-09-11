import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Post,
  Put,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Public } from '../common/decorators/public.decorator';
import { EmpleadosService } from './empleados.service';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { mkdirSync } from 'fs';

@Controller('empleados')
export class EmpleadosController {
  constructor(private readonly service: EmpleadosService) { }

  @Public()
  @Get('catalogos')
  catalogos() {
    return this.service.catalogos();
  }

  @UseGuards(JwtAuthGuard)
  @Get()
  lista() {
    return this.service.findAll();
  }

  // ✅ Solo ADMIN o SUPERVISOR pueden ver la contraseña de un empleado al editar
  @UseGuards(JwtAuthGuard)
  @Get(':id/password')
  verPassword(@Req() req: any, @Param('id') id: string) {
    const rol = String(req.user?.rol ?? req.user?.role ?? '').toLowerCase();
    if (!['admin', 'administrador', 'supervisor'].some((r) => rol.includes(r))) {
      throw new ForbiddenException(
        'Solo administradores y supervisores pueden ver la contraseña',
      );
    }
    return this.service.obtenerPassword(id);
  }

  // ✅ Solo ADMIN o SUPERVISOR pueden crear; y queda registrado QUIÉN creó
  @UseGuards(JwtAuthGuard)
  @Post()
  async crear(@Req() req: any, @Body() dto: any) {
    const rol = String(req.user?.rol ?? req.user?.role ?? '').toLowerCase();
    if (
      rol &&
      !['admin', 'administrador', 'supervisor'].some((r) => rol.includes(r))
    ) {
      throw new ForbiddenException(
        'Solo admin o supervisor pueden crear empleados',
      );
    }
    // ✅ Solo un ADMIN puede crear otra cuenta de Administrador (evita escalamiento de privilegios)
    const tipoSolicitado = String(dto.rol || dto.type || '').toLowerCase();
    if (
      ['admin', 'administrador'].includes(tipoSolicitado) &&
      !rol.includes('admin')
    ) {
      throw new ForbiddenException(
        'Solo un administrador puede crear otra cuenta de administrador',
      );
    }
    const idCreador = BigInt(req.user?.id_empleado ?? req.user?.id);
    const creadoPor = await this.service.nombreEmpleado(idCreador);
    return this.service.crearDirecto(dto, creadoPor);
  }

  @UseGuards(JwtAuthGuard)
  @Put(':id')
  actualizar(@Param('id') id: string, @Body() dto: any) {
    return this.service.actualizar(id, dto);
  }

  @UseGuards(JwtAuthGuard)
  @Delete(':id')
  desactivar(@Param('id') id: string) {
    return this.service.desactivar(id);
  }

  @Post('hijos/documento')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (req, file, cb) => {
          mkdirSync('./uploads/hijos', { recursive: true });
          cb(null, './uploads/hijos');
        },
        filename: (req, file, cb) =>
          cb(
            null,
            `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9.\-]/g, '_')}`,
          ),
      }),
      fileFilter: (req, file, cb) => {
        const ok = /image\/(png|jpe?g|webp)|application\/pdf/.test(
          file.mimetype,
        );
        cb(null, ok);
      },
    }),
  )
  subirDocumentoHijo(@UploadedFile() file: any) {
    if (!file) {
      throw new BadRequestException('No se recibió archivo');
    }
    return { url: `/uploads/hijos/${file.filename}` };
  }

  @UseGuards(JwtAuthGuard)
  @Post('marcar-creador')
  async marcarCreador(@Req() req: any, @Body() body: { email: string }) {
    const idCreador = BigInt(req.user?.id_empleado ?? req.user?.id);
    return this.service.marcarCreadoPorEmail(body?.email, idCreador);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/reactivar')
  reactivar(@Param('id') id: string) {
    return this.service.reactivar(id);
  }

  @Post('foto-perfil')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (req, file, cb) => {
          mkdirSync('./uploads/perfil', { recursive: true });
          cb(null, './uploads/perfil');
        },
        filename: (req, file, cb) =>
          cb(null, `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9.\-]/g, '_')}`),
      }),
      fileFilter: (req, file, cb) => cb(null, /image\/(png|jpe?g|webp)/.test(file.mimetype)),
    }),
  )
  subirFotoPerfil(@UploadedFile() file: any) {
    if (!file) throw new BadRequestException('No se recibió imagen');
    return { url: `/uploads/perfil/${file.filename}` };
  }
}