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
  UseInterceptors,
} from '@nestjs/common';
import { Public } from '../auth/decorators/public.decorator';
import { EmpleadosService } from './empleados.service';
import { FileInterceptor } from '@nestjs/platform-express';
import { almacenamientoEn } from '../core/common/utils/subida-archivos.util';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';

interface PeticionAutenticada {
  user?: Partial<JwtPayload> & { role?: string };
}

@Controller('empleados')
export class EmpleadosController {
  constructor(private readonly service: EmpleadosService) { }

  private rolDe(req: PeticionAutenticada): string {
    return String(req.user?.rol ?? req.user?.role ?? '').toLowerCase();
  }

  private esAdminOSupervisor(rol: string): boolean {
    return ['admin', 'administrador', 'supervisor'].some((r) => rol.includes(r));
  }

  private idUsuarioDe(req: PeticionAutenticada): bigint {
    return BigInt(req.user?.id_empleado ?? req.user?.id);
  }

  @Public()
  @Get('catalogos')
  catalogos() {
    return this.service.catalogos();
  }

  @Get()
  lista() {
    return this.service.findAll();
  }

  @Get(':id/password')
  verPassword(@Req() req: PeticionAutenticada, @Param('id') id: string) {
    const rol = this.rolDe(req);
    if (!this.esAdminOSupervisor(rol)) {
      throw new ForbiddenException(
        'Solo administradores y supervisores pueden ver la contraseña',
      );
    }
    return this.service.obtenerPassword(id);
  }

  @Post()
  async crear(@Req() req: PeticionAutenticada, @Body() dto: any) {
    const rol = this.rolDe(req);
    if (rol && !this.esAdminOSupervisor(rol)) {
      throw new ForbiddenException(
        'Solo admin o supervisor pueden crear empleados',
      );
    }
    const tipoSolicitado = String(dto.rol || dto.type || '').toLowerCase();
    if (
      ['admin', 'administrador'].includes(tipoSolicitado) &&
      !rol.includes('admin')
    ) {
      throw new ForbiddenException(
        'Solo un administrador puede crear otra cuenta de administrador',
      );
    }
    const idCreador = this.idUsuarioDe(req);
    const creadoPor = await this.service.nombreEmpleado(idCreador);
    return this.service.crearDirecto(dto, creadoPor);
  }

  @Put(':id')
  actualizar(
    @Param('id') id: string,
    @Body() dto: any,
    @Req() req: PeticionAutenticada,
  ) {
    return this.service.actualizar(id, dto, this.idUsuarioDe(req));
  }

  @Delete(':id')
  desactivar(@Param('id') id: string) {
    return this.service.desactivar(id);
  }

  @Public()
  @Post('hijos/documento')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: almacenamientoEn('./uploads/hijos'),
      fileFilter: (_req, file, cb) => {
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

  @Post('marcar-creador')
  async marcarCreador(@Req() req: PeticionAutenticada, @Body() body: { email: string }) {
    const idCreador = this.idUsuarioDe(req);
    return this.service.marcarCreadoPorEmail(body?.email, idCreador);
  }

  @Post(':id/reactivar')
  reactivar(@Param('id') id: string) {
    return this.service.reactivar(id);
  }

  @Public()
  @Post('foto-perfil')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: almacenamientoEn('./uploads/perfil'),
      fileFilter: (_req, file, cb) => cb(null, /image\/(png|jpe?g|webp)/.test(file.mimetype)),
    }),
  )
  subirFotoPerfil(@UploadedFile() file: any) {
    if (!file) throw new BadRequestException('No se recibió imagen');
    return { url: `/uploads/perfil/${file.filename}` };
  }
}