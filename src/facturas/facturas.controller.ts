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
import { join } from 'path';
import { almacenamientoEn } from '../core/common/utils/subida-archivos.util';
import { FacturasService } from './facturas.service';
import { CreateFacturaDto } from './dto/create-factura.dto';

@Controller('facturas')
export class FacturasController {
  constructor(private readonly service: FacturasService) {}

  @Get()
  planilla() {
    return this.service.planilla();
  }

  @Get(['mia/:empleadoId', 'por-empleado/:empleadoId'])
  mia(@Param('empleadoId') id: string) {
    return this.service.mia(id);
  }

  @Post()
  @UseInterceptors(
    FileInterceptor('archivo', {
      storage: almacenamientoEn(join(process.cwd(), 'uploads', 'facturas'), '_'),
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  async subir(@Body() dto: CreateFacturaDto, @UploadedFile() archivo?: any) {
    if (!archivo) throw new BadRequestException('Debes seleccionar un archivo');
    return this.service.subir(dto, archivo);
  }

  @Delete(':empleadoId/:mes')
  async eliminar(@Param('empleadoId') id: string, @Param('mes') mes: string) {
    return this.service.eliminar(id, mes);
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
