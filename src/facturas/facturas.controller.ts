import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import type { Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { mkdirSync } from 'fs';
import { join } from 'path';
import { FacturasService } from './facturas.service';
import { FacturasGateway } from './facturas.gateway';
import { CreateFacturaDto } from './dto/create-factura.dto';
import { Public } from '../common/decorators/public.decorator';

@Public()
@Controller('facturas')
export class FacturasController {
  constructor(
    private readonly service: FacturasService,
    private readonly gateway: FacturasGateway,
  ) {}

  @Get()
  planilla() {
    return this.service.planilla();
  }

  @Get('mia/:empleadoId')
  mia(@Param('empleadoId') id: string) {
    return this.service.mia(id);
  }

  @Get('por-empleado/:empleadoId')
  porEmpleado(@Param('empleadoId') id: string) {
    return this.service.mia(id);
  }

  @Post()
  @UseInterceptors(
    FileInterceptor('archivo', {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          const dir = join(process.cwd(), 'uploads', 'facturas');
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
  async subir(@Body() dto: CreateFacturaDto, @UploadedFile() archivo?: any) {
    if (!archivo) throw new BadRequestException('Debes seleccionar un archivo');
    const resultado = await this.service.subir(dto, archivo);
    this.gateway.notificar({
      action: resultado.reemplazada ? 'REEMPLAZADA' : 'SUBIDA',
      idEmpleado: dto.id_empleado,
      periodo: dto.periodo,
      fileName: archivo.originalname,
      message: resultado.reemplazada
        ? `Se reemplazó tu factura de ${dto.periodo}.`
        : `Te subieron tu factura de ${dto.periodo}.`,
    });
    return resultado;
  }

  @Delete(':empleadoId/:mes')
  async eliminar(@Param('empleadoId') id: string, @Param('mes') mes: string) {
    const res = await this.service.eliminar(id, mes);
    this.gateway.notificar({
      action: 'ELIMINADA',
      idEmpleado: id,
      periodo: mes,
    });
    return res;
  }

  @Post('descargar-zip')
  async descargarZip(
    @Body() body: { ids?: number[]; mes?: string },
    @Res() res: Response,
  ) {
    const zipBuffer = await this.service.generarZip(body.ids || [], body.mes);
    res.set({
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="FACTURAS_${body.mes || 'MAJO'}.zip"`,
      'Content-Length': zipBuffer.length,
    });
    res.send(zipBuffer);
  }
}
