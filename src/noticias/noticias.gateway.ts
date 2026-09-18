import {
    WebSocketGateway,
    WebSocketServer,
    OnGatewayConnection,
    OnGatewayDisconnect,
    SubscribeMessage,
    MessageBody,
    ConnectedSocket,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

@WebSocketGateway({
  namespace: "/notificaciones",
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

export class NotificacionesGateway
    implements OnGatewayConnection, OnGatewayDisconnect {
    @WebSocketServer()
    server: Server;

    // Mapa de usuarios conectados: userId -> Set de socketIds
    private userSockets: Map<string, Set<string>> = new Map();

    handleConnection(client: Socket) {
        const userId = client.handshake.query.userId as string;

        if (userId) {
            if (!this.userSockets.has(userId)) {
                this.userSockets.set(userId, new Set());
            }
            this.userSockets.get(userId)!.add(client.id);
            console.log(`✅ Usuario ${userId} conectado. Total sockets: ${this.userSockets.get(userId)!.size}`);
        }
    }

    handleDisconnect(client: Socket) {
        const userId = client.handshake.query.userId as string;

        if (userId && this.userSockets.has(userId)) {
            this.userSockets.get(userId)!.delete(client.id);
            if (this.userSockets.get(userId)!.size === 0) {
                this.userSockets.delete(userId);
            }
            console.log(`❌ Usuario ${userId} desconectado`);
        }
    }

    // Método para emitir a TODOS los usuarios (cuando admin crea anuncio)
    emitAnuncioNuevo(payload: any) {
        this.server.emit('anuncio_publicado', payload);
    }

    // Métodos en tiempo real para Chistes
    emitChisteCreado(payload: any) {
        this.server.emit('chiste_creado', payload);
    }

    emitChisteEstadoCambiado(payload: any) {
        this.server.emit('chiste_estado_cambiado', payload);
    }

    emitChisteReaccionado(payload: any) {
        this.server.emit('chiste_reaccionado', payload);
    }

    emitChisteComentarioCreado(payload: any) {
        this.server.emit('chiste_comentario_creado', payload);
    }

    emitChisteEliminado(payload: any) {
        this.server.emit('chiste_eliminado', payload);
    }

    // Evento para que el cliente se una a una "sala" de usuario
    @SubscribeMessage('join_user_room')
    handleJoinUserRoom(
        @ConnectedSocket() client: Socket,
        @MessageBody() data: { userId: string },
    ) {
        client.join(`user_${data.userId}`);
        console.log(`📥 Socket ${client.id} unido a sala user_${data.userId}`);
    }
}