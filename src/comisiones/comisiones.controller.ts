import {
  Controller,
  Get,
  Post,
  Put,
  Param,
  Delete,
  Body,
  ParseIntPipe,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { ComisionVentaService } from './comisiones.service';
import { CrearComisionDto } from './dto/crear-comision.dto';
import { ActualizarComisionDto } from './dto/actualizar-comision.dto';

@Controller('comisiones')
export class ComisionVentaController {
  constructor(private readonly service: ComisionVentaService) {}

  private exigirRol(user: JwtPayload, ...roles: string[]) {
    if (!roles.includes(user.rol)) {
      throw new Error('Acceso denegado');
    }
  }

  @Get('mis-ventas')
  async misVentas(@CurrentUser() user: JwtPayload) {
    return this.service.misVentas(user.id_empleado);
  }

  @Post('mis-ventas')
  async crearVenta(
    @CurrentUser() user: JwtPayload,
    @Body() dto: CrearComisionDto,
  ) {
    return this.service.crearVenta(user.id_empleado, dto);
  }

  @Get('equipo')
  async ventasEquipo(@CurrentUser() user: JwtPayload) {
    this.exigirRol(user, 'Supervisor', 'Admin');
    return this.service.ventasEquipo(user.id_empleado);
  }

  @Get('equipo/asesor/:idAsesor')
  async ventasDeUnAsesor(
    @CurrentUser() user: JwtPayload,
    @Param('idAsesor', ParseIntPipe) idAsesor: number,
  ) {
    return this.service.ventasDeUnAsesor(user.id_empleado, idAsesor);
  }

  @Post('equipo/asesor/:idAsesor')
  async crearVentaParaAsesor(
    @CurrentUser() user: JwtPayload,
    @Param('idAsesor', ParseIntPipe) idAsesor: number,
    @Body() dto: CrearComisionDto,
  ) {
    this.exigirRol(user, 'Supervisor');
    return this.service.crearVentaParaAsesor(user.id_empleado, idAsesor, dto);
  }

  @Get('todas')
  async ventasTodas(@CurrentUser() user: JwtPayload) {
    this.exigirRol(user, 'Admin', 'Supervisor', 'Empleado');
    return this.service.ventasTodos();
  }

  @Get('asesor/:idAsesor')
  async ventasDeCualquierAsesor(
    @CurrentUser() user: JwtPayload,
    @Param('idAsesor', ParseIntPipe) idAsesor: number,
  ) {
    this.exigirRol(user, 'Admin');
    return this.service.ventasDeCualquierAsesor(idAsesor);
  }

  @Post('asesor/:idAsesor')
  async crearVentaParaCualquierAsesor(
    @CurrentUser() user: JwtPayload,
    @Param('idAsesor', ParseIntPipe) idAsesor: number,
    @Body() dto: CrearComisionDto,
  ) {
    this.exigirRol(user, 'Admin');
    return this.service.crearVenta(idAsesor, dto);
  }

  @Delete(':idVenta')
  async eliminarVenta(
    @CurrentUser() user: JwtPayload,
    @Param('idVenta', ParseIntPipe) idVenta: number,
  ) {
    this.exigirRol(user, 'Supervisor', 'Admin');
    return this.service.eliminarVenta(idVenta, user.id_empleado, user.rol);
  }

  @Put(':idVenta')
  async actualizarVenta(
    @CurrentUser() user: JwtPayload,
    @Param('idVenta', ParseIntPipe) idVenta: number,
    @Body() dto: ActualizarComisionDto,
  ) {
    this.exigirRol(user, 'Supervisor', 'Admin', 'Empleado');
    return this.service.actualizarVenta(
      idVenta,
      user.id_empleado,
      user.rol,
      dto,
    );
  }
}
