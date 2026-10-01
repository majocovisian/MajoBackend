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
import { CurrentUser } from '../auth/decorators/current-user.decorator';

type UsuarioJwt = { id: number; rol: string };

const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

@Controller('reportes')
export class ReportesController {
  constructor(private readonly reportesService: ReportesService) { }

  private enviar(res: Response, buffer: Buffer, nombreArchivo: string) {
    res.setHeader('Content-Type', XLSX_MIME);
    res.setHeader('Content-Disposition', `attachment; filename="${nombreArchivo}"`);
    res.send(buffer);
  }

  // IDs de empleados que el usuario puede exportar (null = todos, solo admin)
  @Get('empleados-permitidos')
  async empleadosPermitidos(@CurrentUser() user: UsuarioJwt) {
    const ids = await this.reportesService.empleadosPermitidos(user);
    return {
      ids,
      tienePracticantes: await this.reportesService.tienePracticantes(ids),
    };
  }

  @Get('diario')
  @UsePipes(new ValidationPipe({ transform: true }))
  async descargarReporteDiario(
    @Query() dto: ReporteDiarioDto,
    @CurrentUser() user: UsuarioJwt,
    @Res() res: Response,
  ) {
    const permitidos = await this.reportesService.empleadosPermitidos(user);
    const { buffer, nombreArchivo } =
      await this.reportesService.generarReporteDiario(dto, permitidos);
    this.enviar(res, buffer as Buffer, nombreArchivo);
  }

  @Get('mensual')
  @UsePipes(new ValidationPipe({ transform: true }))
  async descargarReporteMensual(
    @Query() dto: ReporteMensualDto,
    @CurrentUser() user: UsuarioJwt,
    @Res() res: Response,
  ) {
    const permitidos = await this.reportesService.empleadosPermitidos(user);
    const { buffer, nombreArchivo } =
      await this.reportesService.generarReporteMensual(dto, permitidos);
    this.enviar(res, buffer as Buffer, nombreArchivo);
  }

  @Get('ventas')
  @UsePipes(new ValidationPipe({ transform: true }))
  async descargarReporteVentas(
    @Query() dto: ReporteVentasDto,
    @CurrentUser() user: UsuarioJwt,
    @Res() res: Response,
  ) {
    const permitidos = await this.reportesService.empleadosPermitidos(user);
    const { buffer, nombreArchivo } =
      await this.reportesService.generarReporteVentas(dto, permitidos);
    this.enviar(res, buffer as Buffer, nombreArchivo);
  }

  @Get('practicantes')
  @UsePipes(new ValidationPipe({ transform: true }))
  async descargarReportePracticantes(
    @Query() dto: ReportePracticantesDto,
    @CurrentUser() user: UsuarioJwt,
    @Res() res: Response,
  ) {
    const permitidos = await this.reportesService.empleadosPermitidos(user);
    const { buffer, nombreArchivo } =
      await this.reportesService.generarReportePracticantes(dto, permitidos);
    this.enviar(res, buffer as Buffer, nombreArchivo);
  }
}
