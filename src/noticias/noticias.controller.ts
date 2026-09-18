import {
  Controller,
  Get,
  Post,
  Patch,
  Put,
  Delete,
  Body,
  Param,
  UseGuards,
} from '@nestjs/common';
import { NoticiasService } from './noticias.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CrearNoticiaDto } from './dto/crear-noticia.dto';
import { ActualizarNoticiaDto } from './dto/actualizar-noticia.dto';
import { CrearChisteDto } from './dto/crear-chiste.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Public } from '../auth/decorators/public.decorator';

interface UserPayload {
  id: string;
  id_empleado?: string;
  rol: string;
}

@Controller('noticias')
export class NoticiasController {
  constructor(private readonly noticiasService: NoticiasService) {}

  // ==========================================
  // --- NOTICIAS ---
  // ==========================================

  @Get()
  async getNoticias() {
    return this.noticiasService.getNoticias();
  }

  @UseGuards(JwtAuthGuard)
  @Post()
  async crearNoticia(
    @Body() dto: CrearNoticiaDto,
    @CurrentUser() user: UserPayload,
  ) {
    return this.noticiasService.crearNoticia(dto, user.rol);
  }

  @UseGuards(JwtAuthGuard)
  @Put(':id')
  async actualizarNoticia(
    @Param('id') id: string,
    @Body() dto: ActualizarNoticiaDto,
    @CurrentUser() user: UserPayload,
  ) {
    return this.noticiasService.actualizarNoticia(id, dto, user.rol);
  }

  @UseGuards(JwtAuthGuard)
  @Delete(':id')
  async eliminarNoticia(
    @Param('id') id: string,
    @CurrentUser() user: UserPayload,
  ) {
    return this.noticiasService.eliminarNoticia(id, user.rol);
  }

  // ==========================================
  // --- NOTIFICACIONES ---
  // ==========================================

  @UseGuards(JwtAuthGuard)
  @Get('notificaciones')
  async getNotificaciones(@CurrentUser() user: UserPayload) {
    const usuarioId = user.id_empleado ?? user.id;
    return this.noticiasService.getNotificaciones(usuarioId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('notificaciones/no-leidas')
  async getNotificacionesNoLeidas(@CurrentUser() user: UserPayload) {
    const usuarioId = user.id_empleado ?? user.id;
    return this.noticiasService.getNotificacionesNoLeidas(usuarioId);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('notificaciones/:id/leida')
  async marcarNotificacionLeida(
    @Param('id') id: string,
    @CurrentUser() user: UserPayload,
  ) {
    const usuarioId = user.id_empleado ?? user.id;
    return this.noticiasService.marcarNotificacionLeida(id, usuarioId);
  }

  // ==========================================
  // --- CUMPLEAÑOS ---
  // ==========================================

  @Get('cumpleanos')
  @Public()
  async getCumpleanos() {
    return this.noticiasService.findCumpleanos();
  }

  // ==========================================
  // --- CHISTES ---
  // ==========================================

  @UseGuards(JwtAuthGuard)
  @Get('chistes')
  getChistes(@CurrentUser() user: UserPayload) {
    const usuarioId = user.id_empleado ?? user.id;
    return this.noticiasService.getChistes(usuarioId, user.rol);
  }

  @UseGuards(JwtAuthGuard)
  @Post('chistes')
  async crearChiste(
    @Body() dto: CrearChisteDto,
    @CurrentUser() user: UserPayload,
  ) {
    const usuarioId = user.id_empleado ?? user.id;
    return this.noticiasService.crearChiste(dto, usuarioId, user.rol);
  }

  @UseGuards(JwtAuthGuard)
  @Delete('chistes/:id/cancelar')
  async cancelarChistePropio(
    @Param('id') id: string,
    @CurrentUser() user: UserPayload,
  ) {
    const usuarioId = user.id_empleado ?? user.id;
    return this.noticiasService.cancelarChistePropio(id, usuarioId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('chistes/solicitudes')
  async getSolicitudesChistes(@CurrentUser() user: UserPayload) {
    return this.noticiasService.getSolicitudesChistes(user.rol);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('chistes/:id/estado')
  async cambiarEstadoChiste(
    @Param('id') id: string,
    @Body('estado') estado: 'aprobado' | 'rechazado' | 'oculto',
    @CurrentUser() user: UserPayload,
  ) {
    return this.noticiasService.cambiarEstadoChiste(id, estado, user.rol);
  }

  @UseGuards(JwtAuthGuard)
  @Post('chistes/:id/reaccion')
  async reaccionarChiste(
    @Param('id') id: string,
    @Body('tipo') tipo: 'like' | 'dislike',
    @CurrentUser() user: UserPayload,
  ) {
    const usuarioId = user.id_empleado ?? user.id;
    return this.noticiasService.reaccionarChiste(id, tipo, usuarioId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('chistes/:id/comentarios')
  async getComentariosChiste(@Param('id') id: string) {
    return this.noticiasService.getComentariosChiste(id);
  }

  @UseGuards(JwtAuthGuard)
  @Post('chistes/:id/comentarios')
  async agregarComentarioChiste(
    @Param('id') id: string,
    @Body('comentario') comentario: string,
    @CurrentUser() user: UserPayload,
  ) {
    const usuarioId = user.id_empleado ?? user.id;
    return this.noticiasService.agregarComentarioChiste(id, comentario, usuarioId);
  }

  // IMPORTANTE: Definir la ruta específica ANTES de la parametrizada (:id)
  @UseGuards(JwtAuthGuard)
  @Delete('chistes/todos/borrar')
  async eliminarTodosLosChistes(@CurrentUser() user: UserPayload) {
    return this.noticiasService.eliminarTodosLosChistes(user.rol);
  }

  @UseGuards(JwtAuthGuard)
  @Delete('chistes/:id')
  async eliminarChiste(
    @Param('id') id: string,
    @CurrentUser() user: UserPayload,
  ) {
    return this.noticiasService.eliminarChiste(id, user.rol);
  }
}
