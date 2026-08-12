import {
  Controller,
  Get,
  Put,
  Query,
  Param,
  Body,
  ParseIntPipe,
} from '@nestjs/common';
import { EstadisticasService } from './estadisticas.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { FiltrosEstadisticasDto } from './dto/filtros-estadisticas.dto';
import { ActualizarRegistroDto } from './dto/actualizar-registro.dto';

// Controlador de estadisticas de asistencia, protegido globalmente por JwtAuthGuard
@Controller('estadisticas')
export class EstadisticasController {
  constructor(private readonly estadisticasService: EstadisticasService) {}

  // Lista de empleados para el select segun rol del usuario autenticado
  @Get('empleados')
  async getEmpleados(
    @Query('estado') estado: string | undefined,
    @CurrentUser() user: { id: string; rol: string },
  ) {
    return this.estadisticasService.getEmpleadosParaFiltro(
      BigInt(user.id),
      user.rol,
      estado,
    );
  }

  // Resumen mensual legacy (query params) - se mantiene para no romper el hook actual
  @Get('resumen-mensual')
  async getResumenMensual(
    @Query() filtros: FiltrosEstadisticasDto,
    @CurrentUser() user: { id: string; rol: string },
  ) {
    return this.estadisticasService.getResumenMensual(
      filtros,
      BigInt(user.id),
      user.rol,
    );
  }

  // Resumen por ruta: /api/estadisticas/:anio/:mes/:idEmpleado - respuesta completa precalculada
  @Get(':anio/:mes/:id')
  async getResumenPorRuta(
    @Param('anio', ParseIntPipe) anio: number,
    @Param('mes', ParseIntPipe) mes: number,
    @Param('id', ParseIntPipe) idEmpleado: number,
    @CurrentUser() user: { id: string; rol: string },
  ) {
    return this.estadisticasService.getResumenPorRuta(
      anio,
      mes,
      BigInt(idEmpleado),
      BigInt(user.id),
      user.rol,
    );
  }

  // Edita un registro de horario (Supervisor solo entrada, Admin todos los campos)
  @Put('registro/:id')
  async actualizarRegistro(
    @Param('id') id: string,
    @Body() dto: ActualizarRegistroDto,
    @CurrentUser() user: { id: string; rol: string },
  ) {
    return this.estadisticasService.actualizarRegistro(
      id,
      dto,
      BigInt(user.id),
      user.rol,
    );
  }
}
