import {
  Controller,
  Get,
  Put,
  Delete,
  Query,
  Param,
  Body,
  ParseIntPipe,
  ForbiddenException,
  Req,
} from '@nestjs/common';
import { EstadisticasService } from './estadisticas.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { FiltrosEstadisticasDto } from './dto/filtros-estadisticas.dto';
import { ActualizarRegistroDto } from './dto/actualizar-registro.dto';

@Controller('estadisticas')
export class EstadisticasController {
  constructor(private readonly estadisticasService: EstadisticasService) {}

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

  @Get('dia/:id/:fecha')
  async getDetalleDia(
    @Param('id', ParseIntPipe) idEmpleado: number,
    @Param('fecha') fecha: string,
    @CurrentUser() user: { id: string; rol: string },
  ) {
    return this.estadisticasService.getDetalleDia(
      BigInt(idEmpleado),
      fecha,
      BigInt(user.id),
      user.rol,
    );
  }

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

  @Delete('registro/:id')
  async eliminarRegistro(
    @Param('id') id: string,
    @CurrentUser() user: { id: string; rol: string },
  ) {
    return this.estadisticasService.eliminarRegistro(
      id,
      BigInt(user.id),
      user.rol,
    );
  }

  @Get('mensual/:idEmpleado')
  mensualEmpleado(
    @Param('idEmpleado') idEmpleado: string,
    @CurrentUser() user: { id: string; rol: string },
    @Query('mes') mes?: string,
  ) {
    return this.estadisticasService.getResumenMensualEmpleado(
      BigInt(idEmpleado),
      mes,
      BigInt(user.id),
      user.rol,
    );
  }

  @Get('panel-admin')
  async getPanelAdmin(
    @Query('periodo') periodo: 'diario' | 'semanal' | 'mensual' = 'semanal',
    @CurrentUser() user: { id: string; rol: string },
  ) {
    // ✅ La validación de roles ya se hace dentro del servicio,
    // pero mantenemos esto como capa extra de seguridad si lo deseas.
    const rol = (user.rol ?? '').toLowerCase().trim();
    if (!['admin', 'supervisor', 'empleado'].includes(rol)) {
      throw new ForbiddenException(
        'No tienes autorización para ver este panel',
      );
    }

    // ✅ CORRECCIÓN: Pasar explícitamente 'empleado' como cuarto argumento
    // para mantener compatibilidad con la lógica original de horarios fijos.
    return this.estadisticasService.getPanelAdmin(
      BigInt(user.id),
      rol,
      periodo,
      'empleado',
    );
  }

  @Get('ranking-asistencia')
  async getRankingAsistencia(
    @CurrentUser() user: { id: string; rol: string },
    @Query('mes') mes?: string,
  ) {
    return this.estadisticasService.getRankingAsistencia(
      BigInt(user.id),
      user.rol,
      mes,
    );
  }

  @Get('reporte-dia')
  async getReporteDia(
    @CurrentUser() user: { id: string; rol: string },
    @Query('modo') modo?: string,
    @Query('search') search?: string,
    @Query('tipoUsuario') tipoUsuario?: string,
    @Query('fecha') fecha?: string,
  ) {
    return this.estadisticasService.getReporteDia(
      BigInt(user.id),
      user.rol,
      modo === 'todos' ? 'todos' : 'recientes',
      search,
      tipoUsuario === 'practicante' ? 'practicante' : 'empleado',
      fecha,
    );
  }
}
