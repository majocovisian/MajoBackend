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
import {
  ActualizarEstadoDto,
  AsignarRegistrosDto,
  CrearEstadoDto,
  CrearComentarioDto,
  DiasPermitidosDto,
  EditarRegistroDto,
  ListarRegistrosDto,
  OrdenEstadosDto,
  ReasignarMasivoDto,
  ReasignarRegistroDto,
  VentasDesdeDto,
  VerificarNumerosDto,
} from './dto/bases.dto';

@Controller('bases')
export class BasesController {
  constructor(private readonly service: BasesService) {}

  private exigirAdmin(user: JwtPayload) {
    if (user.rol !== 'Admin') {
      throw new ForbiddenException('Solo el administrador puede hacer esto');
    }
  }

  private exigirAdminOSupervisor(user: JwtPayload) {
    if (user.rol !== 'Admin' && user.rol !== 'Supervisor') {
      throw new ForbiddenException('Acceso denegado');
    }
  }

  @Get('estados')
  estados() {
    return this.service.listarEstados();
  }

  @Get('estados/catalogo')
  catalogoEstados(@CurrentUser() user: JwtPayload) {
    this.exigirAdmin(user);
    return this.service.listarCatalogoEstados();
  }

  @Post('estados')
  crearEstado(@CurrentUser() user: JwtPayload, @Body() dto: CrearEstadoDto) {
    this.exigirAdmin(user);
    return this.service.crearEstado(dto.nombre, dto.color);
  }

  @Patch('estados/orden')
  ordenarEstados(
    @CurrentUser() user: JwtPayload,
    @Body() dto: OrdenEstadosDto,
  ) {
    this.exigirAdmin(user);
    return this.service.ordenarEstados(dto.ids);
  }

  @Patch('estados/:id')
  actualizarEstado(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ActualizarEstadoDto,
  ) {
    this.exigirAdmin(user);
    return this.service.actualizarEstado(id, dto);
  }

  @Delete('estados/:id')
  eliminarEstado(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    this.exigirAdmin(user);
    return this.service.eliminarEstado(id);
  }

  @Post('verificar-numeros')
  @HttpCode(200)
  verificarNumeros(
    @CurrentUser() user: JwtPayload,
    @Body() dto: VerificarNumerosDto,
  ) {
    this.exigirAdmin(user);
    return this.service.verificarNumeros(dto.numeros);
  }

  @Post('asignar')
  asignar(@CurrentUser() user: JwtPayload, @Body() dto: AsignarRegistrosDto) {
    this.exigirAdmin(user);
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
  opcionesFiltro(@CurrentUser() user: JwtPayload) {
    this.exigirAdminOSupervisor(user);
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
    this.exigirAdmin(user);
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
    this.exigirAdmin(user);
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
    this.exigirAdmin(user);
    return this.service.eliminarRegistro(id, user);
  }

  @Get('registros/:id/comentarios')
  listarComentarios(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.listarComentarios(id, user);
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
