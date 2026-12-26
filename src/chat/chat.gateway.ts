import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  ConnectedSocket,
  MessageBody,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import {
  Inject,
  forwardRef,
  Logger,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ChatService } from './chat.service';
import { CrearMensajeDto } from './dto/crear-mensaje.dto';
import {
  ActualizarMensajePayloadDto,
  MarcarLeidoDto,
  EscribiendoDto,
  EliminarConversacionDto,
  ReaccionDto,
} from './dto/socket-payloads.dto';
import { PrismaService } from '../core/prisma/prisma.service';
import { serializarBigInt, toBigInt } from '../core/common/utils/bigint.util';

@WebSocketGateway({
  namespace: '/chat',
  cors: {
    origin: (origin: string, callback: (err: Error | null, allow?: boolean) => void) => {
      const allowedOrigins = process.env.CORS_ORIGINS?.split(',') || [];
      if (process.env.NODE_ENV === 'development' && origin?.includes('localhost')) return callback(null, true);
      if (origin && allowedOrigins.includes(origin)) return callback(null, true);
      if (!origin) return callback(null, true);
      return callback(null, false);
    },
    credentials: true,
  },
  transports: ['websocket', 'polling'],
})
@UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server: Server;
  private readonly logger = new Logger(ChatGateway.name);

  private readonly historialEventos = new Map<string, number[]>();

  private readonly usuariosConectados = new Map<number, Set<string>>();
  private readonly ultimaConexion = new Map<number, Date>();

  constructor(
    private jwtService: JwtService,
    @Inject(forwardRef(() => ChatService))
    private chatService: ChatService,
    private prisma: PrismaService,
  ) { }

  async handleConnection(client: Socket) {
    try {
      const token =
        client.handshake.auth.token || (client.handshake.query.token as string);

      if (!token) {
        this.logger.warn('Conexión rechazada: sin token');
        client.disconnect(true);
        return;
      }

      const payload = this.jwtService.verify(token);
      const idEmpleado = Number(payload.id_empleado || payload.id);

      if (!idEmpleado) {
        this.logger.warn('Conexión rechazada: token sin ID válido');
        client.disconnect(true);
        return;
      }

      client.join(`user_${idEmpleado}`);

      (client as any).userId = idEmpleado;

      const yaEstabaConectado = this.usuariosConectados.has(idEmpleado);
      if (!yaEstabaConectado) {
        this.usuariosConectados.set(idEmpleado, new Set());
      }
      this.usuariosConectados.get(idEmpleado)!.add(client.id);
      this.ultimaConexion.delete(idEmpleado);

      client.emit('usuarios_en_linea_inicial', {
        ids: Array.from(this.usuariosConectados.keys()).filter(
          (id) => id !== idEmpleado,
        ),
      });

      if (!yaEstabaConectado) {
        this.server.emit('usuario_conectado', { idEmpleado });
      }

      this.logger.log(`Usuario ${idEmpleado} autenticado y conectado a user_${idEmpleado}`);
    } catch (error: unknown) {
      const errorName = error instanceof Error ? error.name : '';
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      const reason =
        errorName === 'TokenExpiredError' ? 'token_expired' : 'invalid_token';
      this.logger.error(`Error de autenticación (${reason}): ${errorMessage}`);
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    const idEmpleado = (client as any).userId;
    this.historialEventos.delete(`${idEmpleado}`);
    this.logger.log(`Cliente desconectado: ${client.id}`);

    if (!idEmpleado) return;

    const sockets = this.usuariosConectados.get(idEmpleado);
    if (!sockets) return;
    sockets.delete(client.id);

    if (sockets.size === 0) {
      this.usuariosConectados.delete(idEmpleado);
      const ahora = new Date();
      this.ultimaConexion.set(idEmpleado, ahora);
      this.server.emit('usuario_desconectado', {
        idEmpleado,
        ultimaConexion: ahora.toISOString(),
      });
    }
  }

  private emitirAUsuario(idEmpleado: number, evento: string, data: any) {
    try {
      this.server.to(`user_${idEmpleado}`).emit(evento, serializarBigInt(data));
    } catch (error: any) {
      this.logger.error(`Error emitiendo a usuario ${idEmpleado}: ${error.message}`);
    }
  }

  private async emitirAParticipantes(
    idConversacion: bigint,
    evento: string,
    data: any,
    excluirEmpleado?: number,
  ) {
    const participantes = await this.prisma.chat_participante.findMany({
      where: {
        id_conversacion: idConversacion,
        activo: true,
        ...(excluirEmpleado !== undefined && {
          id_empleado: { not: toBigInt(excluirEmpleado) },
        }),
      },
      select: { id_empleado: true },
    });
    participantes.forEach((part) => {
      this.emitirAUsuario(Number(part.id_empleado), evento, data);
    });
  }

  private estaLimitado(
    userId: number,
    clave: string,
    maxEventos: number,
    ventanaMs: number,
  ): boolean {
    const llave = `${userId}:${clave}`;
    const ahora = Date.now();
    const previos = (this.historialEventos.get(llave) ?? []).filter(
      (t) => ahora - t < ventanaMs,
    );
    if (previos.length >= maxEventos) {
      this.historialEventos.set(llave, previos);
      return true;
    }
    previos.push(ahora);
    this.historialEventos.set(llave, previos);
    return false;
  }

  @SubscribeMessage('enviar_mensaje')
  async manejarEnviarMensaje(
    @ConnectedSocket() client: Socket,
    @MessageBody() dto: CrearMensajeDto,
  ) {
    const userId = (client as any).userId;

    if (!userId) {
      return { status: 'error', message: 'No autenticado' };
    }

    if (this.estaLimitado(userId, 'enviar_mensaje', 20, 10_000)) {
      return {
        status: 'error',
        message: 'Estás enviando mensajes muy rápido. Esperá un momento.',
      };
    }

    if (!dto?.id_conversacion) {
      return { status: 'error', message: 'id_conversacion es requerido' };
    }

    try {
      const mensaje = await this.chatService.enviarMensaje(dto, userId);

      await this.emitirAParticipantes(
        toBigInt(dto.id_conversacion),
        'nuevo_mensaje',
        mensaje,
      );

      return { status: 'ok', mensaje };
    } catch (error: any) {
      this.logger.error(`Error en enviar_mensaje: ${error.message}`);
      return { status: 'error', message: error.message };
    }
  }

  @SubscribeMessage('actualizar_mensaje')
  async manejarActualizarMensaje(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: ActualizarMensajePayloadDto,
  ) {
    const userId = (client as any).userId;
    if (!userId) return { status: 'error', message: 'No autenticado' };

    try {
      const mensaje = await this.chatService.actualizarMensaje(
        data.id_mensaje,
        data.datos,
        userId,
      );

      const msg = await this.prisma.chat_mensaje.findUnique({
        where: { id: toBigInt(data.id_mensaje) },
        select: { id_conversacion: true },
      });

      if (msg) {
        await this.emitirAParticipantes(
          msg.id_conversacion,
          'mensaje_actualizado',
          mensaje,
        );
      }

      return { status: 'ok', mensaje };
    } catch (error: any) {
      return { status: 'error', message: error.message };
    }
  }

  @SubscribeMessage('agregar_reaccion')
  async manejarAgregarReaccion(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: ReaccionDto,
  ) {
    const userId = (client as any).userId;
    if (!userId) return { status: 'error', message: 'No autenticado' };
    if (this.estaLimitado(userId, 'reaccion', 30, 10_000)) return;

    try {
      const { idConversacion, reaccion } =
        await this.chatService.agregarReaccion(
          data.id_mensaje,
          data.emoji,
          userId,
        );
      await this.emitirAParticipantes(
        idConversacion,
        'reaccion_agregada',
        reaccion,
      );
      return { status: 'ok' };
    } catch (error: any) {
      return { status: 'error', message: error.message };
    }
  }

  @SubscribeMessage('quitar_reaccion')
  async manejarQuitarReaccion(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: ReaccionDto,
  ) {
    const userId = (client as any).userId;
    if (!userId) return { status: 'error', message: 'No autenticado' };
    if (this.estaLimitado(userId, 'reaccion', 30, 10_000)) return;

    try {
      const { idConversacion } = await this.chatService.quitarReaccion(
        data.id_mensaje,
        data.emoji,
        userId,
      );
      await this.emitirAParticipantes(idConversacion, 'reaccion_quitada', {
        id_mensaje: data.id_mensaje,
        id_empleado: userId,
        emoji: data.emoji,
      });
      return { status: 'ok' };
    } catch (error: any) {
      return { status: 'error', message: error.message };
    }
  }

  @SubscribeMessage('marcar_leido')
  async manejarMarcarLeido(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: MarcarLeidoDto,
  ) {
    const userId = (client as any).userId;
    if (!userId) return;

    await this.chatService.marcarComoLeido(
      data.id_conversacion,
      data.id_mensaje,
      userId,
    );

    await this.emitirAParticipantes(
      toBigInt(data.id_conversacion),
      'mensaje_leido',
      {
        id_conversacion: data.id_conversacion,
        id_mensaje: data.id_mensaje,
        id_empleado: userId,
      },
      userId,
    );
  }

  @SubscribeMessage('escribiendo')
  async manejarEscribiendo(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: EscribiendoDto,
  ) {
    const userId = (client as any).userId;
    if (!userId) return;

    if (this.estaLimitado(userId, 'escribiendo', 10, 10_000)) return;

    await this.emitirAParticipantes(
      toBigInt(data.id_conversacion),
      'usuario_escribiendo',
      {
        idEmpleado: userId,
        id_conversacion: data.id_conversacion,
      },
      userId,
    );
  }

  @SubscribeMessage('eliminar_conversacion_para_mi')
  async manejarEliminarConversacionParaMi(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: EliminarConversacionDto,
  ) {
    const userId = (client as any).userId;
    if (!userId) return { status: 'error', message: 'No autenticado' };

    try {
      await this.chatService.eliminarConversacionParaMi(
        data.id_conversacion,
        userId,
      );
      this.emitirAUsuario(userId, 'conversacion_eliminada', {
        id_conversacion: data.id_conversacion,
        id_empleado: userId,
        paraTodos: false,
      });
      return { status: 'ok' };
    } catch (error: any) {
      return { status: 'error', message: error.message };
    }
  }

  @SubscribeMessage('eliminar_conversacion_para_todos')
  async manejarEliminarConversacionParaTodos(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: EliminarConversacionDto,
  ) {
    const userId = (client as any).userId;
    if (!userId) return { status: 'error', message: 'No autenticado' };

    try {
      await this.chatService.eliminarConversacionParaTodos(
        data.id_conversacion,
        userId,
      );

      await this.emitirAParticipantes(
        toBigInt(data.id_conversacion),
        'conversacion_eliminada',
        {
          id_conversacion: data.id_conversacion,
          paraTodos: true,
        },
      );

      return { status: 'ok' };
    } catch (error: any) {
      return { status: 'error', message: error.message };
    }
  }

  emitirCambioPermiso(idEmpleado: number, permitido: boolean) {
    this.emitirAUsuario(idEmpleado, 'permiso_admin_actualizado', {
      idEmpleado,
      permitido,
    });
  }

  emitirConversacionOcultaParaEmpleado(
    idConversacion: number,
    idEmpleado: number,
  ) {
    this.emitirAUsuario(idEmpleado, 'conversacion_eliminada', {
      id_conversacion: idConversacion,
      id_empleado: idEmpleado,
      paraTodos: false,
    });
  }

  emitirGrupoEliminado(idConversacion: number, idsEmpleados: number[]) {
    idsEmpleados.forEach((idEmpleado) => {
      this.emitirAUsuario(idEmpleado, 'conversacion_eliminada', {
        id_conversacion: idConversacion,
        paraTodos: true,
      });
    });
  }

  emitirAgregadoAConversacion(idEmpleado: number, idConversacion: number) {
    this.emitirAUsuario(idEmpleado, 'agregado_a_conversacion', {
      id_conversacion: idConversacion,
    });
  }

  estaConectado(idEmpleado: number): boolean {
    return this.usuariosConectados.has(idEmpleado);
  }

  obtenerUltimaConexion(idEmpleado: number): Date | null {
    return this.ultimaConexion.get(idEmpleado) ?? null;
  }
}
