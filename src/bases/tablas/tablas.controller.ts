import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../auth/interfaces/jwt-payload.interface';
import {
  ActualizarTablaDto,
  CrearTablaDto,
  GuardarFilaDto,
  ListarFilasDto,
  PermisoDto,
} from './tablas.dto';
import { TablasService } from './tablas.service';

@Controller('ventas-tablas')
export class TablasController {
  constructor(private readonly service: TablasService) {}

  private exigirAdmin(user: JwtPayload) {
    if (user.rol !== 'Admin') {
      throw new ForbiddenException('Solo el administrador puede hacer esto');
    }
  }

  @Get()
  listar(@CurrentUser() user: JwtPayload) {
    return this.service.listar(user);
  }

  @Post()
  crear(@CurrentUser() user: JwtPayload, @Body() dto: CrearTablaDto) {
    this.exigirAdmin(user);
    return this.service.crear(dto);
  }

  @Get('permisos')
  permisos(@CurrentUser() user: JwtPayload) {
    this.exigirAdmin(user);
    return this.service.listarPermisos();
  }

  @Put('permisos')
  guardarPermiso(@CurrentUser() user: JwtPayload, @Body() dto: PermisoDto) {
    this.exigirAdmin(user);
    return this.service.guardarPermiso(dto);
  }

  @Patch(':id')
  actualizar(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ActualizarTablaDto,
  ) {
    this.exigirAdmin(user);
    return this.service.actualizar(id, dto);
  }

  @Delete(':id')
  eliminar(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    this.exigirAdmin(user);
    return this.service.eliminar(id);
  }

  @Get(':id/responsables')
  responsables(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.responsables(id, user);
  }

  @Get(':id/personas')
  personas(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.listarPersonas(id, user);
  }

  @Get(':id/filas')
  filas(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Query() query: ListarFilasDto,
  ) {
    return this.service.listarFilas(id, query, user);
  }

  @Post(':id/filas')
  crearFila(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: GuardarFilaDto,
  ) {
    return this.service.crearFila(id, dto, user);
  }

  @Get(':id/filas/:fila/historial/:columna')
  historial(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Param('fila', ParseIntPipe) fila: number,
    @Param('columna') columna: string,
  ) {
    return this.service.historial(id, fila, columna, user);
  }

  @Patch(':id/filas/:fila')
  editarFila(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Param('fila', ParseIntPipe) fila: number,
    @Body() dto: GuardarFilaDto,
  ) {
    return this.service.editarFila(id, fila, dto, user);
  }

  @Delete(':id/filas/:fila')
  eliminarFila(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Param('fila', ParseIntPipe) fila: number,
  ) {
    return this.service.eliminarFila(id, fila, user);
  }
}
