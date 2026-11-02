import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { Server, Socket } from 'socket.io';

@WebSocketGateway({
  namespace: "/facturas",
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

export class FacturasGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer() server: Server;

  private readonly logger = new Logger(FacturasGateway.name);

  handleConnection(client: Socket) {
    this.logger.log(`Conectado: ${client.id}`);
  }
  handleDisconnect(client: Socket) {
    this.logger.log(`Desconectado: ${client.id}`);
  }

  notificar(payload: {
    action: 'SUBIDA' | 'REEMPLAZADA' | 'ELIMINADA';
    idEmpleado: string;
    periodo?: string;
    fileName?: string;
    message?: string;
  }) {
    this.server.emit('factura_actualizada', {
      ...payload,
      message:
        payload.message ??
        (payload.action === 'SUBIDA'
          ? 'Se subió una factura nueva.'
          : payload.action === 'REEMPLAZADA'
            ? 'Se reemplazó la factura.'
            : 'Se eliminó la factura.'),
    });
  }
}
