import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { Server, Socket } from 'socket.io';

@WebSocketGateway({
  namespace: "/justificaciones",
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

export class JustificacionesGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(JustificacionesGateway.name);

  handleConnection(client: Socket) {
    this.logger.log(`Cliente conectado: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Cliente desconectado: ${client.id}`);
  }

  notificarCreada(justificacion: any) {
    this.server.emit('justificacion:creada', justificacion);
  }

  notificarActualizada(justificacion: any) {
    this.server.emit('justificacion:actualizada', justificacion);
  }

  notificarEliminada(id: any) {
    this.server.emit('justificacion:eliminada', id);
  }

  notificarNotificacion(
    tipo: 'subida' | 'aprobada' | 'rechazada',
    justificacion: any,
    destinatarioId: string | number,
  ) {
    this.server.emit('justificacion:notificacion', {
      tipo,
      destinatarioId: String(destinatarioId),
      justificacion,
    });
  }
}
