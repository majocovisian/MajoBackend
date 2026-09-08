// src/asistencia/asistencia.controller.ts
import { Controller, Get, Post, Body, Param, Query, Req, UseGuards } from '@nestjs/common';
import { AsistenciaService } from './asistencia.service';
import { AsistenciaGateway } from './asistencia.gateway';
import { RegistrarTiempoDto } from './dto/registrar-tiempo.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Controller('asistencia')
export class AsistenciaController {
  constructor(
    private readonly asistenciaService: AsistenciaService,
    private readonly gateway: AsistenciaGateway,
  ) { }

  @Post('registrar')
  @UseGuards(JwtAuthGuard)
  async registrar(@Req() req: any, @Body() dto: RegistrarTiempoDto) {
    const id = BigInt(req.user?.id_empleado ?? req.user?.id ?? req.user?.sub);
    const registro = await this.asistenciaService.registrarTiempo(id, dto.tipo as any);
    this.gateway.notificarCambio(dto.tipo, id, registro);
    return registro;
  }

  @Get('estado-dia/:idEmpleado')
  @UseGuards(JwtAuthGuard)
  estadoDia(@Param('idEmpleado') idEmpleado: string) {
    return this.asistenciaService.obtenerEstadoDelDia(BigInt(idEmpleado));
  }

  @Get('calendario-semanal/:idEmpleado')
  @UseGuards(JwtAuthGuard)
  calendarioSemanal(
    @Param('idEmpleado') idEmpleado: string,
    @Query('fecha') fecha: string,
  ) {
    return this.asistenciaService.obtenerEstadoCalendarioSemanal(
      BigInt(idEmpleado),
      new Date(fecha),
    );
  }

  @Get('calendario-mensual/:idEmpleado')
  @UseGuards(JwtAuthGuard)
  calendarioMensual(
    @Param('idEmpleado') idEmpleado: string,
    @Query('anio') anio: string,
    @Query('mes') mes: string,
  ) {
    const hoy = new Date();
    return this.asistenciaService.obtenerCalendarioMensual(
      BigInt(idEmpleado),
      anio ? Number(anio) : hoy.getFullYear(),
      mes ? Number(mes) : hoy.getMonth() + 1,
    );
  }

  @Post('salida-automatica')
  async salidaAutomatica() {
    const resultados = await this.asistenciaService.procesarSalidaAutomatica();
    for (const reg of resultados) {
      this.gateway.notificarCambio('salida_automatica', reg.id_empleado, reg);
    }
    return resultados;
  }
}