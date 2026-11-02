import {
    WebSocketGateway,
    WebSocketServer,
    SubscribeMessage,
    MessageBody,
    ConnectedSocket,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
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

export class NotificacionesGateway {
    @WebSocketServer()
    server: Server;

    private readonly logger = new Logger(NotificacionesGateway.name);

    emitAnuncioNuevo(payload: any) {
        this.server.emit('anuncio_publicado', payload);
    }

    emitNoticiasActualizadas() {
        this.server.emit('noticias:actualizado');
    }

    emitChistesActualizados() {
        this.server.emit('chistes:actualizado');
    }

    @SubscribeMessage('join_user_room')
    handleJoinUserRoom(
        @ConnectedSocket() client: Socket,
        @MessageBody() data: { userId: string },
    ) {
        client.join(`user_${data.userId}`);
        this.logger.log(`Socket ${client.id} unido a sala user_${data.userId}`);
    }
}