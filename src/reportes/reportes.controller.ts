import {
  Controller,
  Get,
  Query,
  Res,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import type { Response } from 'express';
import { ReportesService } from './reportes.service';
import {
  ReporteDiarioDto,
  ReporteMensualDto,
  ReporteVentasDto,
  ReportePracticantesDto,
} from './dto/reportes.dto';

@Controller('reportes')
export class ReportesController {
  constructor(private readonly reportesService: ReportesService) { }

  @Get('diario')
  @UsePipes(new ValidationPipe({ transform: true }))
  async descargarReporteDiario(
    @Query() dto: ReporteDiarioDto,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.reportesService.generarReporteDiario(dto);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(buffer);
  }

  @Get('mensual')
  @UsePipes(new ValidationPipe({ transform: true }))
  async descargarReporteMensual(
    @Query() dto: ReporteMensualDto,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.reportesService.generarReporteMensual(dto);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(buffer);
  }

  @Get('ventas')
  @UsePipes(new ValidationPipe({ transform: true }))
  async descargarReporteVentas(
    @Query() dto: ReporteVentasDto,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.reportesService.generarReporteVentas(dto);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(buffer);
  }

  @Get('practicantes')
  @UsePipes(new ValidationPipe({ transform: true }))
  async descargarReportePracticantes(
    @Query() dto: ReportePracticantesDto,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.reportesService.generarReportePracticantes(dto);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${nombreArchivo}"`);
    res.send(buffer);
  }
}
