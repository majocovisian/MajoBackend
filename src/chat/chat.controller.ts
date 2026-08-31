import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { mkdirSync } from 'fs';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ChatService } from './chat.service';
import { CrearMensajeDto } from './dto/create-chat.dto';
import { EditarMensajeDto } from './dto/update-chat.dto';

const storage = diskStorage({
  destination: (req, file, cb) => {
    mkdirSync('./uploads/chat', { recursive: true });
    cb(null, './uploads/chat');
  },
  filename: (req, file, cb) =>
    cb(
      null,
      `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9.-]/g, '_')}`,
    ),
});

@Controller('chat')
export class ChatController {
  constructor(private readonly service: ChatService) {}

  @UseGuards(JwtAuthGuard)
  @Get('contactos')
  contactos(@CurrentUser() user: any) {
    return this.service.getContactos(Number(user.id));
  }

  @UseGuards(JwtAuthGuard)
  @Get('conversaciones')
  conversaciones(@CurrentUser() user: any) {
    return this.service.getConversaciones(Number(user.id));
  }

  @UseGuards(JwtAuthGuard)
  @Post('conversaciones/start')
  start(@CurrentUser() user: any, @Body() body: { userId: number }) {
    return this.service.startConversation(Number(user.id), Number(body.userId));
  }

  @UseGuards(JwtAuthGuard)
  @Post('grupos')
  crearGrupo(
    @CurrentUser() user: any,
    @Body() body: { nombre: string; miembroIds: number[] },
  ) {
    return this.service.crearGrupo(
      Number(user.id),
      body.nombre,
      body.miembroIds,
    );
  }

  @UseGuards(JwtAuthGuard)
  @Get('conversaciones/:id/mensajes')
  mensajes(@Param('id') id: string, @CurrentUser() user: any) {
    return this.service.getMensajes(Number(id), Number(user.id));
  }

  @UseGuards(JwtAuthGuard)
  @Post('mensajes')
  crear(
    @CurrentUser() user: any,
    @Body() dto: CrearMensajeDto & { id_respuesta_a?: number },
  ) {
    return this.service.crearMensaje(
      Number(user.id),
      dto.conversacionId,
      dto.texto ?? '',
      dto.adjuntos ?? [],
      dto.id_respuesta_a,
    );
  }

  @UseGuards(JwtAuthGuard)
  @Patch('mensajes/:id')
  editar(
    @Param('id') id: string,
    @CurrentUser() user: any,
    @Body() dto: EditarMensajeDto,
  ) {
    return this.service.editarMensaje(Number(id), dto.texto, Number(user.id));
  }

  @UseGuards(JwtAuthGuard)
  @Patch('mensajes/:id/anular')
  anular(@Param('id') id: string, @CurrentUser() user: any) {
    return this.service.anularMensaje(Number(id), Number(user.id));
  }

  @UseGuards(JwtAuthGuard)
  @Delete('mensajes/:id')
  eliminar(@Param('id') id: string, @CurrentUser() user: any) {
    return this.service.eliminarMensaje(Number(id), Number(user.id));
  }

  @UseGuards(JwtAuthGuard)
  @Patch('mensajes/:id/fijar')
  fijar(@Param('id') id: string, @CurrentUser() user: any) {
    return this.service.toggleFijarMensaje(Number(id), Number(user.id));
  }

  @UseGuards(JwtAuthGuard)
  @Post('mensajes/:id/reaccionar')
  reaccionar(
    @Param('id') id: string,
    @CurrentUser() user: any,
    @Body() body: { emoji: string },
  ) {
    return this.service.reaccionarMensaje(
      Number(id),
      body.emoji,
      Number(user.id),
    );
  }

  @UseGuards(JwtAuthGuard)
  @Post('permiso-admin/:empleadoId')
  permiso(
    @Param('empleadoId') empleadoId: string,
    @CurrentUser() user: any,
    @Body() body: { activo: boolean },
  ) {
    return this.service.togglePermisoAdmin(
      Number(empleadoId),
      Number(user.id),
      Boolean(body.activo),
    );
  }

  @UseGuards(JwtAuthGuard)
  @Post('adjuntos')
  @UseInterceptors(FilesInterceptor('files', 10, { storage }))
  subir(@UploadedFiles() files: any[]) {
    return this.service.guardarAdjuntos(files);
  }
}
