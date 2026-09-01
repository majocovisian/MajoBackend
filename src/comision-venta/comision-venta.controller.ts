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
import { ComisionVentaService } from './comision-venta.service';
import { CrearComisionDto } from './dto/crear-comision.dto';
import { ActualizarComisionDto } from './dto/actualizar-comision.dto';

interface JwtPayload {
  id: number;
  usuario: string;
  rol: string;
  id_empleado: number;
}

@Controller('comisiones')
export class ComisionVentaController {
  constructor(private readonly service: ComisionVentaService) {}

  // ─────────────────────────────────────────────
  // EMPLEADO: solo puede ver y crear sus propias ventas
  // ─────────────────────────────────────────────
  @Get('mis-ventas')
  async misVentas(@CurrentUser() user: JwtPayload) {
    return this.service.misVentas(user.id_empleado);
  }

  // El empleado crea una venta para sí mismo
  @Post('mis-ventas')
  async crearVenta(
    @CurrentUser() user: JwtPayload,
    @Body() dto: CrearComisionDto,
  ) {
    return this.service.crearVenta(user.id_empleado, dto);
  }

  // ─────────────────────────────────────────────
  // SUPERVISOR: ve su equipo y crea/edita para sus asesores
  // ─────────────────────────────────────────────
  @Get('equipo')
  async ventasEquipo(@CurrentUser() user: JwtPayload) {
    if (user.rol !== 'Supervisor' && user.rol !== 'Admin') {
      throw new Error('Acceso denegado');
    }
    return this.service.ventasEquipo(user.id_empleado);
  }

  @Get('equipo/asesor/:idAsesor')
  async ventasDeUnAsesor(
    @CurrentUser() user: JwtPayload,
    @Param('idAsesor', ParseIntPipe) idAsesor: number,
  ) {
    return this.service.ventasDeUnAsesor(user.id_empleado, idAsesor);
  }

  // Supervisor crea una venta PARA un asesor de su equipo
  @Post('equipo/asesor/:idAsesor')
  async crearVentaParaAsesor(
    @CurrentUser() user: JwtPayload,
    @Param('idAsesor', ParseIntPipe) idAsesor: number,
    @Body() dto: CrearComisionDto,
  ) {
    if (user.rol !== 'Supervisor') {
      throw new Error('Acceso denegado');
    }
    return this.service.crearVentaParaAsesor(user.id_empleado, idAsesor, dto);
  }

  // ─────────────────────────────────────────────
  // ADMIN: ve todos y crea/edita para cualquier asesor
  // ─────────────────────────────────────────────
  @Get('todas')
  async ventasTodas(@CurrentUser() user: JwtPayload) {
    if (user.rol !== 'Admin' && user.rol !== 'Supervisor' && user.rol !== 'Empleado') {
      throw new Error('Acceso denegado');
    }
    return this.service.ventasTodos();
  }

  @Get('asesor/:idAsesor')
  async ventasDeCualquierAsesor(
    @CurrentUser() user: JwtPayload,
    @Param('idAsesor', ParseIntPipe) idAsesor: number,
  ) {
    if (user.rol !== 'Admin') {
      throw new Error('Acceso denegado');
    }
    return this.service.ventasDeCualquierAsesor(idAsesor);
  }

  // Admin crea una venta PARA cualquier asesor
  @Post('asesor/:idAsesor')
  async crearVentaParaCualquierAsesor(
    @CurrentUser() user: JwtPayload,
    @Param('idAsesor', ParseIntPipe) idAsesor: number,
    @Body() dto: CrearComisionDto,
  ) {
    if (user.rol !== 'Admin') {
      throw new Error('Acceso denegado');
    }
    return this.service.crearVenta(idAsesor, dto);
  }

  // Admin elimina una venta permanentemente de la base de datos
  @Delete(':idVenta')
  async eliminarVenta(
    @CurrentUser() user: JwtPayload,
    @Param('idVenta', ParseIntPipe) idVenta: number,
  ) {
    if (user.rol !== 'Admin') {
      throw new Error('Acceso denegado');
    }
    return this.service.eliminarVenta(idVenta);
  }

  // ─────────────────────────────────────────────
  // EDITAR (Supervisor / Admin)
  // ─────────────────────────────────────────────
  @Put(':idVenta')
  async actualizarVenta(
    @CurrentUser() user: JwtPayload,
    @Param('idVenta', ParseIntPipe) idVenta: number,
    @Body() dto: ActualizarComisionDto,
  ) {
    if (user.rol !== 'Supervisor' && user.rol !== 'Admin') {
      throw new Error('Acceso denegado');
    }
    return this.service.actualizarVenta(
      idVenta,
      user.id_empleado,
      user.rol,
      dto,
    );
  }
}
