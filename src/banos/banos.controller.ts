import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  UploadedFile,
  UseInterceptors,
  Req,
  ForbiddenException,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname } from 'path';
import { IsString, IsNotEmpty } from 'class-validator';
import { BanosService } from './banos.service';
import { CrearBanoDto } from './dto/crear-bano.dto';
import { EditarBanoDto } from './dto/editar-bano.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

class OcuparBanoDto {
  @IsNotEmpty()
  @IsString()
  id_bano: string;
}

const storageBanos = diskStorage({
  destination: './uploads/banos',
  filename: (_req, file, cb) => {
    const uniqueName = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, uniqueName + extname(file.originalname));
  },
});

const uploadLimits = { fileSize: 5 * 1024 * 1024 };

@Controller('banos')
export class BanosController {
  constructor(private readonly banosService: BanosService) { }

  private isAdmin(rol: string | undefined): boolean {
    return rol?.toLowerCase() === 'admin';
  }

  @Get()
  listar() {
    return this.banosService.listarBanos();
  }

  @Post('ocupar')
  @UseGuards(JwtAuthGuard)
  ocupar(@Req() req: any, @Body() dto: OcuparBanoDto) {
    const rolJwt: string = (req.user?.rol ?? '').toLowerCase().trim();
    return this.banosService.ocuparBano(
      BigInt(dto.id_bano),
      BigInt(req.user?.id_empleado ?? req.user?.id ?? req.user?.sub),
      rolJwt,
    );
  }

  @Post('liberar')
  @UseGuards(JwtAuthGuard)
  liberar(@Req() req: any) {
    return this.banosService.liberarBano(
      BigInt(req.user?.id_empleado ?? req.user?.id ?? req.user?.sub),
    );
  }

  @Get('exceso-diario/:idEmpleado')
  @UseGuards(JwtAuthGuard)
  excesoDiario(@Param('idEmpleado') idEmpleado: string) {
    return this.banosService.obtenerExcesoDiario(BigInt(idEmpleado));
  }

  @Get('historial-hoy')
  @UseGuards(JwtAuthGuard)
  historialHoy(@Req() req: any) {
    const rol = (req.user?.rol ?? '').toLowerCase().trim();
    if (!['admin', 'supervisor'].includes(rol)) {
      throw new ForbiddenException(
        'Solo administradores o supervisores pueden ver el historial de baños',
      );
    }
    return this.banosService.obtenerHistorialHoy();
  }

  @Post(':id/ocupar')
  @UseGuards(JwtAuthGuard)
  ocuparPorId(@Req() req: any, @Param('id') id: string) {
    const rolJwt: string = (req.user?.rol ?? '').toLowerCase().trim();
    return this.banosService.ocuparBano(BigInt(id), BigInt(req.user.id), rolJwt);
  }

  @Post(':id/liberar')
  @UseGuards(JwtAuthGuard)
  liberarPorId(
    @Req() req: any,
    @Param('id') _id: string,
    @Body() body: { userId?: string },
  ) {
    const idPropio = String(req.user?.id_empleado ?? req.user?.id ?? '');
    const idObjetivo = body?.userId ? String(body.userId) : idPropio;

    const rol = (req.user?.rol ?? '').toLowerCase().trim();
    if (idObjetivo !== idPropio && !['admin', 'supervisor'].includes(rol)) {
      throw new ForbiddenException(
        'Solo administradores o supervisores pueden liberar el baño de otro empleado',
      );
    }

    return this.banosService.liberarBano(BigInt(idObjetivo));
  }

  @Post()
  @UseInterceptors(FileInterceptor('imagen', { storage: storageBanos, limits: uploadLimits }))
  crear(
    @Req() req: any,
    @Body() dto: CrearBanoDto,
    @UploadedFile() archivo: Express.Multer.File | undefined,
  ) {
    if (!this.isAdmin(req.user?.rol)) {
      throw new ForbiddenException('Solo administradores pueden crear baños');
    }
    return this.banosService.crearBano(dto, archivo);
  }

  @Put(':id')
  @UseInterceptors(FileInterceptor('imagen', { storage: storageBanos, limits: uploadLimits }))
  editar(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: EditarBanoDto,
    @UploadedFile() archivo: Express.Multer.File | undefined,
  ) {
    if (!this.isAdmin(req.user?.rol)) {
      throw new ForbiddenException('Solo administradores pueden editar baños');
    }
    return this.banosService.editarBano(BigInt(id), dto, archivo);
  }

  @Delete(':id')
  eliminar(@Req() req: any, @Param('id') id: string) {
    if (!this.isAdmin(req.user?.rol)) {
      throw new ForbiddenException('Solo administradores pueden eliminar baños');
    }
    return this.banosService.eliminarBano(BigInt(id));
  }

  @Patch(':id/reactivar')
  reactivar(@Param('id') id: string) {
    return this.banosService.reactivarBano(BigInt(id));
  }

  @Post('liberacion-automatica')
  @UseGuards(JwtAuthGuard)
  liberacionAutomatica(@Req() req: any) {
    if (!this.isAdmin(req.user?.rol)) {
      throw new ForbiddenException(
        'Solo administradores pueden ejecutar liberación automática',
      );
    }
    return this.banosService.procesarLiberacionAutomatica();
  }
}