// src/features/asistencia/controllers/asistencia.controller.ts
import {
  Controller,
  Post,
  Get,
  Param,
  Query,
  UseGuards,
  Body,
} from '@nestjs/common';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard'; // Ajusta la ruta a tu guard real
import { CurrentUser } from 'src/auth/decorators/current-user.decorator';
import type { JwtPayload } from 'src/auth/interfaces/jwt-payload.interface';
import { AsistenciaService } from 'src/asistencia/asistencia.service';
import { MarcarAsistenciaDto } from 'src/asistencia/dto/marcar-asistencia.dto';
import { FiltroAsistenciaDto } from 'src/asistencia/dto/filtro-asistencia.dto';

@Controller('asistencia')
@UseGuards(JwtAuthGuard)
export class AsistenciaController {
  constructor(private readonly asistenciaService: AsistenciaService) {}

  @Post('marcar')
  marcar(@CurrentUser() user: JwtPayload, @Body() dto: MarcarAsistenciaDto) {
    return this.asistenciaService.marcar(user, dto);
  }

  @Get('hoy')
  obtenerHoy(@CurrentUser() user: JwtPayload) {
    return this.asistenciaService.obtenerRegistroHoy(BigInt(user.id_empleado));
  }

  @Get('metricas')
  obtenerMetricas(
    @CurrentUser() user: JwtPayload,
    @Query() filtro: FiltroAsistenciaDto,
  ) {
    return this.asistenciaService.obtenerMetricas(
      BigInt(user.id_empleado),
      filtro,
    );
  }

  @Get('calendario')
  obtenerCalendario(
    @CurrentUser() user: JwtPayload,
    @Query() filtro: FiltroAsistenciaDto,
  ) {
    return this.asistenciaService.obtenerCalendario(
      BigInt(user.id_empleado),
      filtro,
    );
  }

  @Get('detalle/:id')
  obtenerDetalle(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.asistenciaService.obtenerDetalle(
      BigInt(user.id_empleado),
      BigInt(id),
    );
  }

  @Post('sincronizar-bano')
  sincronizarBano(
    @CurrentUser() user: JwtPayload,
    @Body() body: { banoTurnoId: number },
  ) {
    return this.asistenciaService.sincronizarBano(
      BigInt(user.id_empleado),
      BigInt(body.banoTurnoId),
    );
  }
}
