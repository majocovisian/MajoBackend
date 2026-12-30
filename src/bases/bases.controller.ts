import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { BasesService } from './bases.service';
import { exigirAdmin } from './exigir-admin';
import { AccesosService } from './tablas/accesos.service';
import {
  AsignarRegistrosDto,
  CrearComentarioDto,
  DiasPermitidosDto,
  EditarRegistroDto,
  ListarRegistrosDto,
  ReasignarMasivoDto,
  ReasignarRegistroDto,
  VentasDesdeDto,
  VerificarNumerosDto,
} from './dto/bases.dto';

@Controller('bases')
export class BasesController {
  constructor(
    private readonly service: BasesService,
    private readonly accesos: AccesosService,
  ) {}

  private exigirAdminOSupervisor(user: JwtPayload) {
    if (user.rol !== 'Admin' && user.rol !== 'Supervisor') {
      throw new ForbiddenException('Acceso denegado');
    }
  }

  @Post('verificar-numeros')
  @HttpCode(200)
  verificarNumeros(
    @CurrentUser() user: JwtPayload,
    @Body() dto: VerificarNumerosDto,
  ) {
    exigirAdmin(user);
    return this.service.verificarNumeros(dto.numeros);
  }

  @Post('asignar')
  asignar(@CurrentUser() user: JwtPayload, @Body() dto: AsignarRegistrosDto) {
    exigirAdmin(user);
    return this.service.asignar(dto, user);
  }

  @Get('registros')
  listarRegistros(
    @CurrentUser() user: JwtPayload,
    @Query() query: ListarRegistrosDto,
  ) {
    return this.service.listarRegistros(query, user);
  }

  @Get('filtros')
  async opcionesFiltro(@CurrentUser() user: JwtPayload) {
    if (!(await this.accesos.esVendedorVodafone(user))) {
      this.exigirAdminOSupervisor(user);
    }
    return this.service.opcionesFiltro(user);
  }

  @Get('asesores/resumen')
  resumenAsesores(@CurrentUser() user: JwtPayload) {
    this.exigirAdminOSupervisor(user);
    return this.service.resumenAsesores(user);
  }

  @Get('asesores/:id/dias')
  diasPermitidos(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.listarDiasPermitidos(id, user);
  }

  @Put('asesores/:id/dias')
  guardarDiasPermitidos(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: DiasPermitidosDto,
  ) {
    exigirAdmin(user);
    return this.service.guardarDiasPermitidos(id, dto.fechas, user);
  }

  @Get('asesores/:id/ventas-desde')
  ventasDesde(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.obtenerVentasDesde(id, user);
  }

  @Put('asesores/:id/ventas-desde')
  guardarVentasDesde(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: VentasDesdeDto,
  ) {
    exigirAdmin(user);
    return this.service.guardarVentasDesde(id, dto.desde, user);
  }

  @Patch('registros/reasignar')
  reasignarMasivo(
    @CurrentUser() user: JwtPayload,
    @Body() dto: ReasignarMasivoDto,
  ) {
    this.exigirAdminOSupervisor(user);
    return this.service.reasignarMasivo(dto.ids, dto.id_asesor, user);
  }

  @Patch('registros/:id')
  editar(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: EditarRegistroDto,
  ) {
    return this.service.editarRegistro(
      id,
      dto.id_estado,
      dto.observacion,
      user,
    );
  }

  @Patch('registros/:id/reasignar')
  reasignar(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ReasignarRegistroDto,
  ) {
    this.exigirAdminOSupervisor(user);
    return this.service.reasignarRegistro(id, dto.id_asesor, user);
  }

  @Delete('registros/:id')
  eliminar(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    exigirAdmin(user);
    return this.service.eliminarRegistro(id, user);
  }

  @Get('registros/:id/comentarios')
  listarComentarios(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.listarComentarios(id, user);
  }

  @Get('registros/:id/historial')
  listarHistorial(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Query('campo') campo?: string,
  ) {
    return this.service.listarHistorial(id, campo, user);
  }

  @Post('registros/:id/comentarios')
  agregarComentario(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CrearComentarioDto,
  ) {
    return this.service.agregarComentario(id, dto.texto, user);
  }
}
