import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Query,
  Body,
  UploadedFiles,
  UseInterceptors,
  Res,
  Req,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import { existsSync, mkdirSync, createReadStream } from 'fs';
import type { Response } from 'express';
import { HonorariosService } from './honorarios.service';
import { UploadHonorarioDto } from 'src/honorarios/dto/upload-honorario.dto';

const MESES_NOMBRES = [
  'ENERO',
  'FEBRERO',
  'MARZO',
  'ABRIL',
  'MAYO',
  'JUNIO',
  'JULIO',
  'AGOSTO',
  'SEPTIEMBRE',
  'OCTUBRE',
  'NOVIEMBRE',
  'DICIEMBRE',
];

const UPLOAD_DIR = join(process.cwd(), 'uploads', 'honorarios');
if (!existsSync(UPLOAD_DIR)) {
  mkdirSync(UPLOAD_DIR, { recursive: true });
}

@Controller('honorarios')
export class HonorariosController {
  constructor(private readonly service: HonorariosService) {}

  private isAdmin(rol: string | undefined): boolean {
    return rol?.toLowerCase() === 'admin';
  }

  // ─── Subir PDF + Foto opcional ───
  @Post('subir')
  @UseInterceptors(
    FilesInterceptor('archivos', 2, {
      storage: diskStorage({
        destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
        filename: (_req, file, cb) => {
          const unique = `${Date.now()}-${Math.round(Math.random() * 1e6)}${extname(file.originalname)}`;
          cb(null, unique);
        },
      }),
      fileFilter: (_req, file, cb) => {
        // ✅ CORREGIDO: escapamos el punto con \.
        const allowed = /\.(pdf|jpg|jpeg|png|webp)$/i;
        if (!allowed.test(extname(file.originalname))) {
          return cb(new BadRequestException('Solo PDF e imágenes'), false);
        }
        cb(null, true);
      },
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  async subirRecibo(
    @Req() req: any,
    @UploadedFiles() archivos: Express.Multer.File[],
    @Body() body: UploadHonorarioDto, // ✅ Ahora usamos el DTO
  ) {
    const userId = req.user?.id;
    const userRol = req.user?.rol;

    if (!userId) throw new ForbiddenException('No autenticado');

    if (!archivos || archivos.length === 0) {
      throw new BadRequestException('Debes subir al menos un archivo PDF');
    }

    const pdfFile = archivos.find((f) => f.mimetype === 'application/pdf');
    const fotoFile = archivos.find((f) => f.mimetype.startsWith('image/'));

    if (!pdfFile) {
      throw new BadRequestException('Debes subir un archivo PDF');
    }

    // El DTO ya valida mes y anio, pero por seguridad validamos de nuevo
    const mesNum = Number(body.mes);
    const anioNum = Number(body.anio);

    if (!mesNum || !anioNum || mesNum < 1 || mesNum > 12 || anioNum < 2020) {
      throw new BadRequestException('Mes y año inválidos');
    }

    // Determinar para quién se sube
    let targetEmpleadoId: number;
    if (body.empleadoId && this.isAdmin(userRol)) {
      targetEmpleadoId = Number(body.empleadoId);
    } else {
      targetEmpleadoId = Number(userId);
    }

    // Validar mes actual (solo para no-admins)
    if (!this.isAdmin(userRol)) {
      const ahora = new Date();
      const mesActual = ahora.getMonth() + 1;
      const anioActual = ahora.getFullYear();

      if (mesNum !== mesActual || anioNum !== anioActual) {
        throw new BadRequestException(
          `Solo puedes subir recibos del mes actual (${MESES_NOMBRES[mesActual - 1]} ${anioActual})`,
        );
      }
    }

    // Obtener datos del empleado para el nombre del archivo
    const empleado = await this.service.getEmpleadoInfo(targetEmpleadoId);
    if (!empleado) throw new NotFoundException('Empleado no encontrado');

    // Construir nombre: APELLIDO_NOMBRE_MES_AÑO.pdf
    const apellido = (empleado.apellidos || 'SIN_APELLIDO')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .toUpperCase();

    const nombre = (empleado.nombres || 'SIN_NOMBRE')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .toUpperCase();

    const mesNombre = MESES_NOMBRES[mesNum - 1];
    const nombreArchivo = `${apellido}_${nombre}_${mesNombre}_${anioNum}.pdf`;

    return this.service.subirRecibo({
      empleadoId: targetEmpleadoId,
      mes: mesNum,
      anio: anioNum,
      rutaArchivo: `/uploads/honorarios/${pdfFile.filename}`,
      rutaFoto: fotoFile ? `/uploads/honorarios/${fotoFile.filename}` : null,
      nombreOriginal: nombreArchivo,
      tipoArchivo: pdfFile.mimetype,
      pesoBytes: pdfFile.size,
    });
  }

  // ─── EMPLEADO: Mi estado del mes actual ───
  @Get('mi-estado')
  async miEstado(@Req() req: any) {
    const userId = req.user?.id;
    if (!userId) throw new ForbiddenException('No autenticado');
    return this.service.getMiEstado(Number(userId));
  }

  // ─── EMPLEADO: Mis recibos históricos ───
  @Get('mis-recibos')
  async misRecibos(@Req() req: any) {
    const userId = req.user?.id;
    if (!userId) throw new ForbiddenException('No autenticado');
    return this.service.getMisRecibos(Number(userId));
  }

  // ─── ADMIN: Lista de todos los empleados con su estado ───
  @Get('lista')
  async lista(@Query('mes') mes?: string, @Query('anio') anio?: string) {
    const ahora = new Date();
    return this.service.getListaAdmin(
      mes ? Number(mes) : ahora.getMonth() + 1,
      anio ? Number(anio) : ahora.getFullYear(),
    );
  }

  // ─── Descargar un recibo individual ───
  @Get('descargar/:id')
  async descargar(
    @Param('id') id: string,
    @Res() res: Response,
    @Req() req: any,
  ) {
    const recibo = await this.service.getReciboById(Number(id));
    if (!recibo) throw new NotFoundException('Recibo no encontrado');

    const userId = Number(req.user?.id);
    if (!this.isAdmin(req.user?.rol) && Number(recibo.id_empleado) !== userId) {
      throw new ForbiddenException('No tienes permiso');
    }

    if (!recibo.ruta_archivo) throw new NotFoundException('Sin archivo');

    const filePath = join(process.cwd(), recibo.ruta_archivo);
    if (!existsSync(filePath))
      throw new NotFoundException('Archivo no encontrado');

    res.download(filePath, recibo.nombre_original || 'recibo.pdf');
  }

  // ─── Ver recibo en el navegador (inline) ───
  @Get('ver/:id')
  async ver(@Param('id') id: string, @Res() res: Response, @Req() req: any) {
    const recibo = await this.service.getReciboById(Number(id));
    if (!recibo) throw new NotFoundException('Recibo no encontrado');

    const userId = Number(req.user?.id);
    if (!this.isAdmin(req.user?.rol) && Number(recibo.id_empleado) !== userId) {
      throw new ForbiddenException('No tienes permiso');
    }

    if (!recibo.ruta_archivo) throw new NotFoundException('Sin archivo');

    const filePath = join(process.cwd(), recibo.ruta_archivo);
    if (!existsSync(filePath))
      throw new NotFoundException('Archivo no encontrado');

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${recibo.nombre_original || 'recibo.pdf'}"`,
    );
    createReadStream(filePath).pipe(res);
  }

  // ─── Descargar ZIP (seleccionados o todos) ───
  @Post('descargar-zip')
  async descargarZip(
    @Body() body: { ids?: number[]; mes?: number; anio?: number },
    @Res() res: Response,
    @Req() req: any, // ✅ Agregamos req para validar permisos
  ) {
    // 🔒 SEGURIDAD: Solo admin puede descargar ZIP (puede contener recibos de todos)
    if (!this.isAdmin(req.user?.rol)) {
      throw new ForbiddenException(
        'Solo administradores pueden descargar archivos en ZIP',
      );
    }

    const ahora = new Date();
    const mes = body.mes || ahora.getMonth() + 1;
    const anio = body.anio || ahora.getFullYear();

    const zipBuffer = await this.service.generarZip(body.ids || [], mes, anio);
    const mesNombre = MESES_NOMBRES[mes - 1];

    res.set({
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="HONORARIOS_${mesNombre}_${anio}.zip"`,
      'Content-Length': zipBuffer.length,
    });
    res.send(zipBuffer);
  }

  // ─── Eliminar recibo ───
  @Delete(':id')
  async eliminar(@Param('id') id: string, @Req() req: any) {
    const recibo = await this.service.getReciboById(Number(id));
    if (!recibo) throw new NotFoundException('Recibo no encontrado');

    const userId = Number(req.user?.id);

    // 🔒 SEGURIDAD: Solo admin o el dueño del recibo puede eliminarlo
    if (!this.isAdmin(req.user?.rol) && Number(recibo.id_empleado) !== userId) {
      throw new ForbiddenException(
        'No tienes permiso para eliminar este recibo',
      );
    }

    return this.service.eliminarRecibo(Number(id));
  }
}
