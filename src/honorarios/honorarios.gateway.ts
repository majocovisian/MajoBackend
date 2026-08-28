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
export class HonorariosGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  handleConnection(client: Socket) {
    console.log(`[WS Honorarios] Cliente conectado: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    console.log(`[WS Honorarios] Cliente desconectado: ${client.id}`);
  }

  notificarReciboSubido(data: any) {
    this.server.emit('honorario:subido', data);
  }

  notificarReciboEliminado(data: any) {
    this.server.emit('honorario:eliminado', data);
  }
}
