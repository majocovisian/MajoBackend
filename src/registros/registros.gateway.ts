import { WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server } from 'socket.io';

@WebSocketGateway({ cors: { origin: '*' } })
export class RegistrosGateway {
  @WebSocketServer() server: Server;

  notificar(evento: string, payload: any) {
    this.server?.emit(evento, payload);
  }
}
