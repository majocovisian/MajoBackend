// src/asistencia/asistencia.controller.ts
import { Controller, Get, Post, Body, Param, Query, Req } from '@nestjs/common';
import { AsistenciaService } from './asistencia.service';
import { AsistenciaGateway } from './asistencia.gateway';
import { RegistrarTiempoDto } from './dto/registrar-tiempo.dto';

@Controller('asistencia')
export class AsistenciaController {
  constructor(
    private readonly asistenciaService: AsistenciaService,
    private readonly gateway: AsistenciaGateway,
  ) {}

  // Fallback REST: marca y avisa por socket
  @Post('registrar')
  async registrar(@Req() req: any, @Body() dto: RegistrarTiempoDto) {
    const registro = await this.asistenciaService.registrarTiempo(
      BigInt(req.user.id),
      dto.tipo,
    );
    this.gateway.notificarCambio(dto.tipo, BigInt(req.user.id), registro);
    return registro;
  }

  @Get('estado-dia/:idEmpleado')
  estadoDia(@Param('idEmpleado') idEmpleado: string) {
    return this.asistenciaService.obtenerEstadoDelDia(BigInt(idEmpleado));
  }

  @Get('calendario-semanal/:idEmpleado')
  calendarioSemanal(
    @Param('idEmpleado') idEmpleado: string,
    @Query('fecha') fecha: string,
  ) {
    return this.asistenciaService.obtenerEstadoCalendarioSemanal(
      BigInt(idEmpleado),
      new Date(fecha),
    );
  }

  // Cron: procesa y avisa cada salida automática
  @Post('salida-automatica')
  async salidaAutomatica() {
    const resultados = await this.asistenciaService.procesarSalidaAutomatica();
    for (const reg of resultados) {
      this.gateway.notificarCambio('salida_automatica', reg.id_empleado, reg);
    }
    return resultados;
  }
}
