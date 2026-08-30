import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

@WebSocketGateway({
  cors: { origin: '*' },
})
export class BanoGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  handleConnection(client: Socket) {
    console.log(`[WS Baños] Cliente conectado: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    console.log(`[WS Baños] Cliente desconectado: ${client.id}`);
  }

  notificarCambio(tipo: string, payload: any) {
    this.server.emit('bano:actualizado', {
      tipo,
      ...payload,
      timestamp: new Date().toISOString(),
    });
  }
}
