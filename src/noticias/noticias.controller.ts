import {
  Controller,
  Get,
  Post,
  Patch,
  Put,
  Delete,
  Body,
  Param,
} from '@nestjs/common';
import { NoticiasService } from './noticias.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CrearNoticiaDto } from './dto/crear-noticia.dto';
import { ActualizarNoticiaDto } from './dto/actualizar-noticia.dto';
import { CrearChisteDto } from './dto/crear-chiste.dto';
import { Public } from '../auth/decorators/public.decorator';

interface UserPayload {
  id: string;
  id_empleado?: string;
  rol: string;
}

@Controller('noticias')
export class NoticiasController {
  constructor(private readonly noticiasService: NoticiasService) {}


  @Get()
  async getNoticias() {
    return this.noticiasService.getNoticias();
  }

  @Post()
  async crearNoticia(
    @Body() dto: CrearNoticiaDto,
    @CurrentUser() user: UserPayload,
  ) {
    return this.noticiasService.crearNoticia(dto, user.rol);
  }

  @Put(':id')
  async actualizarNoticia(
    @Param('id') id: string,
    @Body() dto: ActualizarNoticiaDto,
    @CurrentUser() user: UserPayload,
  ) {
    return this.noticiasService.actualizarNoticia(id, dto, user.rol);
  }

  @Delete(':id')
  async eliminarNoticia(
    @Param('id') id: string,
    @CurrentUser() user: UserPayload,
  ) {
    return this.noticiasService.eliminarNoticia(id, user.rol);
  }


  @Get('notificaciones')
  async getNotificaciones(@CurrentUser() user: UserPayload) {
    const usuarioId = user.id_empleado ?? user.id;
    return this.noticiasService.getNotificaciones(usuarioId);
  }

  @Get('notificaciones/no-leidas')
  async getNotificacionesNoLeidas(@CurrentUser() user: UserPayload) {
    const usuarioId = user.id_empleado ?? user.id;
    return this.noticiasService.getNotificacionesNoLeidas(usuarioId);
  }

  @Patch('notificaciones/leidas')
  async marcarTodasLeidas(@CurrentUser() user: UserPayload) {
    const usuarioId = user.id_empleado ?? user.id;
    return this.noticiasService.marcarTodasLeidas(usuarioId);
  }

  @Patch('notificaciones/:id/leida')
  async marcarNotificacionLeida(
    @Param('id') id: string,
    @CurrentUser() user: UserPayload,
  ) {
    const usuarioId = user.id_empleado ?? user.id;
    return this.noticiasService.marcarNotificacionLeida(id, usuarioId);
  }


  @Get('cumpleanos')
  @Public()
  async getCumpleanos() {
    return this.noticiasService.findCumpleanos();
  }


  @Get('chistes')
  getChistes(@CurrentUser() user?: UserPayload) {
    return this.noticiasService.getChistes(user?.rol);
  }

  @Post('chistes')
  async crearChiste(
    @Body() dto: CrearChisteDto,
    @CurrentUser() user: UserPayload,
  ) {
    const usuarioId = user.id_empleado ?? user.id;
    return this.noticiasService.crearChiste(dto, usuarioId, user.rol);
  }

  @Patch('chistes/:id/estado')
  async cambiarEstadoChiste(
    @Param('id') id: string,
    @Body('estado') estado: 'aprobado' | 'rechazado',
    @CurrentUser() user: UserPayload,
  ) {
    return this.noticiasService.cambiarEstadoChiste(id, estado, user.rol);
  }

  @Delete('chistes/todos/borrar')
  async eliminarTodosLosChistes(@CurrentUser() user: UserPayload) {
    return this.noticiasService.eliminarTodosLosChistes(user.rol);
  }

  @Delete('chistes/:id')
  async eliminarChiste(
    @Param('id') id: string,
    @CurrentUser() user: UserPayload,
  ) {
    return this.noticiasService.eliminarChiste(id, user.rol);
  }
}
