import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

@WebSocketGateway({ cors: { origin: '*' } })
export class FacturasGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer() server: Server;

  handleConnection(client: Socket) {
    console.log(`[WS Facturas] conectado: ${client.id}`);
  }
  handleDisconnect(client: Socket) {
    console.log(`[WS Facturas] desconectado: ${client.id}`);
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
