import { Controller, Get, Post, Patch, Put, Delete, Body, Param, Headers, UseGuards } from '@nestjs/common';
import { NoticiasService } from './noticias.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CrearNoticiaDto } from './dto/crear-noticia.dto';
import { ActualizarNoticiaDto } from './dto/actualizar-noticia.dto';
import { CrearChisteDto } from './dto/crear-chiste.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';


@Controller('noticias')
export class NoticiasController {
    constructor(private readonly noticiasService: NoticiasService) { }

    // --- NOTICIAS ---
   
    @Get()
    async getNoticias() {
        return this.noticiasService.getNoticias();
    }

    @UseGuards(JwtAuthGuard)
    @Post()
    async crearNoticia(
        @Body() dto: CrearNoticiaDto,
        @CurrentUser() user: { id: string; rol: string },
    ) {
        return this.noticiasService.crearNoticia(dto, user.rol);
    }

    @UseGuards(JwtAuthGuard)
    @Put(':id')
    async actualizarNoticia(
        @Param('id') id: string,
        @Body() dto: ActualizarNoticiaDto,
        @CurrentUser() user: { id: string; rol: string },
    ) {
        return this.noticiasService.actualizarNoticia(id, dto, user.rol);
    }

    @UseGuards(JwtAuthGuard)
    @Delete(':id')
    async eliminarNoticia(
        @Param('id') id: string,
        @CurrentUser() user: { id: string; rol: string },
    ) {
        return this.noticiasService.eliminarNoticia(id, user.rol);
    }

    // --- CHISTES ---

    @Get('chistes')
    getChistes(@CurrentUser() user?: { rol?: string }) {
        // Pasa el rol si está autenticado para que el admin pueda ver los chistes pendientes
        return this.noticiasService.getChistes(user?.rol);
    }

    @UseGuards(JwtAuthGuard)
    @Post('chistes')
    async crearChiste(
        @Body() dto: CrearChisteDto,
        @CurrentUser() user: any,
    ) {
        const usuarioId = user.id_empleado ?? user.id;
        return this.noticiasService.crearChiste(dto, usuarioId, user.rol);
    }

    @UseGuards(JwtAuthGuard)
    @Patch('chistes/:id/estado')
    async cambiarEstadoChiste(
        @Param('id') id: string,
        @Body('estado') estado: 'aprobado' | 'rechazado',
        @CurrentUser() user: { id: string; rol: string },
    ) {
        return this.noticiasService.cambiarEstadoChiste(id, estado, user.rol);
    }

    @Patch('chistes/:id/reaccion')
    async reaccionarChiste(
        @Param('id') id: string,
        @Body('tipo') tipo: 'likes' | 'dislikes',
    ) {
        return this.noticiasService.reaccionarChiste(id, tipo);
    }

    
    @Get('cumpleanos')
    async getCumpleanos() {
        return this.noticiasService.findCumpleanos();
    }

    @UseGuards(JwtAuthGuard)
    @Delete('chistes/:id')
    async eliminarChiste(
        @Param('id') id: string,
        @CurrentUser() user: { id: string; rol: string },
    ) {
        return this.noticiasService.eliminarChiste(id, user.rol);
    }

    @UseGuards(JwtAuthGuard)
    @Delete('chistes/todos/borrar')
    async eliminarTodosLosChistes(
        @CurrentUser() user: { id: string; rol: string },
    ) {
        return this.noticiasService.eliminarTodosLosChistes(user.rol);
    }


}