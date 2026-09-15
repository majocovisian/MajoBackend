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
import { Injectable, Inject, forwardRef } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ChatService } from './chat.service';
import { CrearMensajeDto } from './dto/crear-mensaje.dto';
import { ActualizarMensajeDto } from './dto/actualizar-mensaje.dto';
import { PrismaService } from '../prisma/prisma.service';
import { serializarBigInt } from '../common/utils/bigint.util';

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
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server: Server;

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
        console.log('[WS Chat] Conexión rechazada: Sin token');
        client.disconnect(true);
        return;
      }

      // Validar JWT usando la misma clave secreta que AuthModule
      const payload = this.jwtService.verify(token);
      const idEmpleado = Number(payload.id_empleado || payload.id);

      if (!idEmpleado) {
        console.log('[WS Chat] Conexión rechazada: Token sin ID válido');
        client.disconnect(true);
        return;
      }

      // Unir automáticamente a sala privada del usuario
      client.join(`user_${idEmpleado}`);

      // Guardar ID en datos del socket para uso posterior
      (client as any).userId = idEmpleado;

      console.log(
        `[WS Chat] Usuario ${idEmpleado} autenticado y conectado a user_${idEmpleado}`,
      );
    } catch (error: unknown) {
      const errorName = error instanceof Error ? error.name : '';
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      const reason =
        errorName === 'TokenExpiredError' ? 'token_expired' : 'invalid_token';
      console.error(
        `[WS Chat] Error de autenticación (${reason}):`,
        errorMessage,
      );
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    console.log(`[WS Chat] Cliente desconectado: ${client.id}`);
  }

  /**
   * Emite evento SOLO a la sala específica del usuario
   */
  private emitirAUsuario(idEmpleado: number, evento: string, data: any) {
    try {
      this.server.to(`user_${idEmpleado}`).emit(evento, serializarBigInt(data));
    } catch (error: any) {
      console.error(
        `[WS Chat] Error emitiendo a usuario ${idEmpleado}:`,
        error.message,
      );
    }
  }

  @SubscribeMessage('enviar_mensaje')
  async manejarEnviarMensaje(
    @ConnectedSocket() client: Socket,
    @MessageBody() dto: CrearMensajeDto, // ✅ Ya NO necesita idEmpleado
  ) {
    const userId = (client as any).userId;

    if (!userId) {
      return { status: 'error', message: 'No autenticado' };
    }

    if (!dto?.id_conversacion) {
      return { status: 'error', message: 'id_conversacion es requerido' };
    }

    try {
      const mensaje = await this.chatService.enviarMensaje(dto, userId);

      // Obtener participantes activos y enviar solo a ellos
      const participantes = await this.prisma.chat_participante.findMany({
        where: {
          id_conversacion: this.toBigInt(dto.id_conversacion),
          activo: true,
        },
        select: { id_empleado: true },
      });

      participantes.forEach((part) => {
        this.emitirAUsuario(Number(part.id_empleado), 'nuevo_mensaje', mensaje);
      });

      return { status: 'ok', mensaje };
    } catch (error: any) {
      console.error('[WS Chat] Error en enviar_mensaje:', error.message);
      return { status: 'error', message: error.message };
    }
  }

  @SubscribeMessage('actualizar_mensaje')
  async manejarActualizarMensaje(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { id_mensaje: number; datos: ActualizarMensajeDto },
  ) {
    const userId = (client as any).userId;
    if (!userId) return { status: 'error', message: 'No autenticado' };

    try {
      const mensaje = await this.chatService.actualizarMensaje(
        data.id_mensaje,
        data.datos,
        userId,
      );

      // Emitir a todos los participantes de esa conversación
      const msg = await this.prisma.chat_mensaje.findUnique({
        where: { id: this.toBigInt(data.id_mensaje) },
        select: { id_conversacion: true },
      });

      if (msg) {
        const participantes = await this.prisma.chat_participante.findMany({
          where: { id_conversacion: msg.id_conversacion, activo: true },
          select: { id_empleado: true },
        });
        participantes.forEach((part) => {
          this.emitirAUsuario(
            Number(part.id_empleado),
            'mensaje_actualizado',
            mensaje,
          );
        });
      }

      return { status: 'ok', mensaje };
    } catch (error: any) {
      return { status: 'error', message: error.message };
    }
  }

  @SubscribeMessage('marcar_leido')
  async manejarMarcarLeido(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { id_conversacion: number; id_mensaje: number },
  ) {
    const userId = (client as any).userId;
    if (!userId) return;

    await this.chatService.marcarComoLeido(
      data.id_conversacion,
      data.id_mensaje,
      userId,
    );

    // Notificar a otros participantes
    const participantes = await this.prisma.chat_participante.findMany({
      where: {
        id_conversacion: this.toBigInt(data.id_conversacion),
        activo: true,
        id_empleado: { not: this.toBigInt(userId) },
      },
      select: { id_empleado: true },
    });

    participantes.forEach((part) => {
      this.emitirAUsuario(Number(part.id_empleado), 'mensaje_leido', {
        id_conversacion: data.id_conversacion,
        id_mensaje: data.id_mensaje,
        id_empleado: userId,
      });
    });
  }

  @SubscribeMessage('escribiendo')
  async manejarEscribiendo(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { id_conversacion: number },
  ) {
    const userId = (client as any).userId;
    if (!userId) return;

    // Enviar a otros participantes (no a sí mismo)
    const participantes = await this.prisma.chat_participante.findMany({
      where: {
        id_conversacion: this.toBigInt(data.id_conversacion),
        activo: true,
        id_empleado: { not: this.toBigInt(userId) },
      },
      select: { id_empleado: true },
    });

    participantes.forEach((part) => {
      this.emitirAUsuario(Number(part.id_empleado), 'usuario_escribiendo', {
        idEmpleado: userId,
        id_conversacion: data.id_conversacion,
      });
    });
  }

  @SubscribeMessage('agregar_reaccion')
  async manejarAgregarReaccion(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { id_mensaje: number; emoji: string },
  ) {
    const userId = (client as any).userId;
    if (!userId) return { status: 'error', message: 'No autenticado' };

    try {
      const reaccion = await this.chatService.agregarReaccion(
        data.id_mensaje,
        userId,
        data.emoji,
      );

      // Emitir a todos los participantes del chat donde está el mensaje
      const msg = await this.prisma.chat_mensaje.findUnique({
        where: { id: this.toBigInt(data.id_mensaje) },
        select: { id_conversacion: true },
      });

      if (msg) {
        const participantes = await this.prisma.chat_participante.findMany({
          where: { id_conversacion: msg.id_conversacion, activo: true },
          select: { id_empleado: true },
        });
        participantes.forEach((part) => {
          this.emitirAUsuario(
            Number(part.id_empleado),
            'reaccion_agregada',
            reaccion,
          );
        });
      }

      return { status: 'ok', reaccion };
    } catch (error: any) {
      return { status: 'error', message: error.message };
    }
  }

  @SubscribeMessage('quitar_reaccion')
  async manejarQuitarReaccion(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { id_mensaje: number; emoji: string },
  ) {
    const userId = (client as any).userId;
    if (!userId) return { status: 'error', message: 'No autenticado' };

    try {
      await this.chatService.quitarReaccion(
        data.id_mensaje,
        userId,
        data.emoji,
      );

      const msg = await this.prisma.chat_mensaje.findUnique({
        where: { id: this.toBigInt(data.id_mensaje) },
        select: { id_conversacion: true },
      });

      if (msg) {
        const participantes = await this.prisma.chat_participante.findMany({
          where: { id_conversacion: msg.id_conversacion, activo: true },
          select: { id_empleado: true },
        });
        participantes.forEach((part) => {
          this.emitirAUsuario(Number(part.id_empleado), 'reaccion_quitada', {
            id_mensaje: data.id_mensaje,
            id_empleado: userId,
            emoji: data.emoji,
          });
        });
      }

      return { status: 'ok' };
    } catch (error: any) {
      return { status: 'error', message: error.message };
    }
  }

  @SubscribeMessage('eliminar_conversacion_para_mi')
  async manejarEliminarConversacionParaMi(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { id_conversacion: number },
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
    @MessageBody() data: { id_conversacion: number },
  ) {
    const userId = (client as any).userId;
    if (!userId) return { status: 'error', message: 'No autenticado' };

    try {
      await this.chatService.eliminarConversacionParaTodos(
        data.id_conversacion,
        userId,
      );
      this.server.emit('conversacion_eliminada', {
        id_conversacion: data.id_conversacion,
        paraTodos: true,
      });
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

  private toBigInt(value: number | string): bigint {
    return BigInt(Number(value));
  }
}
