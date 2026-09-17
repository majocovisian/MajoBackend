import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UploadedFile,
  UseInterceptors,
  BadRequestException,
  ParseIntPipe,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import { promises as fs } from 'fs';
import { ChatService } from './chat.service';
import { CrearConversacionDto } from './dto/crear-conversacion.dto';
import { CrearMensajeDto } from './dto/crear-mensaje.dto';
import { EditarGrupoDto } from './dto/editar-grupo.dto';
import { AgregarMiembrosDto } from './dto/agregar-miembros.dto';
import { ConfigurarChatDto } from './dto/configurar-chat.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { firmaValida } from './utils/firma-archivo.util';

// ⚠️ Sin svg: un SVG puede llevar <script> embebido y el navegador lo
// ejecuta si alguien lo abre directo desde /uploads - es el vector de XSS
// más barato de este endpoint, así que se saca de la whitelist en vez de
// intentar sanitizarlo.
const ALLOWED_EXTENSIONS =
  /\.(jpg|jpeg|png|gif|webp|bmp|ico|tiff|jfif|mp3|wav|ogg|webm|m4a|aac|flac|wma|pdf|doc|docx|xls|xlsx|ppt|pptx|txt|csv|zip|rar)$/i;
const BLOCKED_EXTENSIONS = /\.(mp4|avi|mov|wmv|flv|mkv|3gp)$/i;

const storage = diskStorage({
  destination: join(process.cwd(), 'uploads', 'chat'),
  filename: (_req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const ext = extname(file.originalname);
    cb(null, `chat_${uniqueSuffix}${ext}`);
  },
});

function fileFilter(_req: any, file: any, cb: any) {
  if (BLOCKED_EXTENSIONS.test(file.originalname)) {
    return cb(
      new BadRequestException('No se permiten archivos de video'),
      false,
    );
  }
  if (!ALLOWED_EXTENSIONS.test(file.originalname)) {
    return cb(new BadRequestException('Tipo de archivo no permitido.'), false);
  }
  cb(null, true);
}

@Controller('chat')
export class ChatController {
  constructor(private chatService: ChatService) {}

  @Post('upload')
  @UseInterceptors(
    FileInterceptor('archivo', {
      storage,
      fileFilter,
      limits: { fileSize: 25 * 1024 * 1024 },
    }),
  )
  async subirArchivo(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('No se recibió ningún archivo');

    // ✅ La extensión ya pasó el whitelist de fileFilter, pero eso solo
    // mira el nombre - acá confirmamos que el CONTENIDO real coincide con
    // lo que dice ser (evita un ejecutable/script renombrado con una
    // extensión permitida).
    const ext = extname(file.originalname);
    const esValido = await firmaValida(file.path, ext);
    if (!esValido) {
      await fs.unlink(file.path).catch(() => {});
      throw new BadRequestException(
        'El contenido del archivo no coincide con su extensión',
      );
    }

    return {
      nombre: file.originalname,
      tipo: file.mimetype,
      url: `/uploads/chat/${file.filename}`,
      size: file.size.toString(),
    };
  }

  // ✅ Usa @CurrentUser() en lugar de body.idEmpleado
  @Post('conversaciones')
  async crearConversacion(
    @Body() dto: CrearConversacionDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.chatService.crearConversacion(dto, user.id_empleado);
  }

  // ✅ Extrae usuario del token, ignora query params
  @Get('conversaciones')
  async obtenerConversaciones(@CurrentUser() user: JwtPayload) {
    return this.chatService.obtenerConversaciones(user.id_empleado);
  }

  // ✅ Valida permiso por token, no por idEmpleado en URL/query.
  // Paginación por cursor: antesDeId trae mensajes anteriores a ese id (ver
  // el comentario en ChatService.obtenerMensajes).
  @Get('conversaciones/:id/mensajes')
  async obtenerMensajes(
    @Param('id', ParseIntPipe) id: number,
    @Query('antesDeId') antesDeId: string | undefined,
    @Query('limit') limit = 50,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.chatService.obtenerMensajes(
      id,
      user.id_empleado,
      antesDeId ? Number(antesDeId) : undefined,
      limit,
    );
  }

  // ✅ Sin idEmpleado en body
  @Post('mensajes')
  async enviarMensajeRest(
    @Body() dto: CrearMensajeDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.chatService.enviarMensaje(dto, user.id_empleado);
  }

  @Put('grupos/:id')
  async editarGrupo(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: EditarGrupoDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.chatService.editarGrupo(id, dto, user.id_empleado);
  }

  @Post('grupos/:id/miembros')
  async agregarMiembros(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AgregarMiembrosDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.chatService.agregarMiembrosGrupo(id, dto, user.id_empleado);
  }

  // ✅ Borrado real de la BD (no confundir con eliminarConversacionParaTodos,
  // que solo oculta). Solo el admin del grupo puede hacerlo.
  @Delete('grupos/:id')
  async eliminarGrupo(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.chatService.eliminarGrupoDefinitivamente(id, user.id_empleado);
  }

  @Delete('grupos/:id/miembros/:idMiembro')
  async expulsarMiembro(
    @Param('id', ParseIntPipe) id: number,
    @Param('idMiembro', ParseIntPipe) idMiembro: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.chatService.expulsarMiembroGrupo(
      id,
      idMiembro,
      user.id_empleado,
    );
  }

  @Post('grupos/:id/salir')
  async salirDelGrupo(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.chatService.salirDelGrupo(id, user.id_empleado);
  }

  // ✅ Solo el creador del grupo puede otorgar/quitar el rol admin.
  @Put('grupos/:id/admin/:idMiembro')
  async otorgarAdminGrupo(
    @Param('id', ParseIntPipe) id: number,
    @Param('idMiembro', ParseIntPipe) idMiembro: number,
    @Body() dto: ConfigurarChatDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.chatService.otorgarAdminGrupo(
      id,
      idMiembro,
      user.id_empleado,
      dto.valor,
    );
  }

  @Put('conversaciones/:id/fijar')
  async configurarFijado(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ConfigurarChatDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.chatService.configurarFijado(id, user.id_empleado, dto.valor);
  }

  @Put('conversaciones/:id/notificaciones')
  async configurarNotificaciones(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ConfigurarChatDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.chatService.configurarNotificaciones(
      id,
      user.id_empleado,
      dto.valor,
    );
  }

  // Estas rutas SÍ reciben ID externo porque son acciones de admin sobre OTROS usuarios
  @Put('admin/permiso/:idEmpleado')
  async cambiarPermisoChatAdmin(
    @Param('idEmpleado', ParseIntPipe) idEmpleado: number,
    @Body() dto: ConfigurarChatDto,
  ) {
    return this.chatService.cambiarPermisoChatAdmin(idEmpleado, dto.valor);
  }

  // ✅ Verifica al usuario autenticado actual, no necesita query param
  @Get('admin/verificar')
  async verificarAdmin(@CurrentUser() user: JwtPayload) {
    const esAdmin = await this.chatService.esAdmin(user.id_empleado);
    return { esAdmin };
  }

  @Get('usuarios')
  async obtenerUsuariosChat() {
    return this.chatService.obtenerUsuariosChat();
  }
}
