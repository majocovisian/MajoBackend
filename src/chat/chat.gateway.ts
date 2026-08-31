import {
  OnGatewayConnection,
  WebSocketGateway,
  OnGatewayInit,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

@WebSocketGateway({ cors: { origin: '*' } })
export class ChatGateway implements OnGatewayConnection {
  @WebSocketServer() server: Server;

  afterInit(server: Server) {
    server.setMaxListeners(50);
    console.log('[ChatGateway] Inicializado y listeners configurados');
  }

  handleConnection(client: Socket) {
    const userId = client.handshake.query.userId as string;
    if (userId) {
      client.join(`user:${userId}`);
    }
  }

  aUsuario(userId: number | string, evento: string, payload: any) {
    this.server?.to(`user:${userId}`).emit(evento, payload);
  }

  aVarios(userIds: (number | string)[], evento: string, payload: any) {
    userIds.forEach((id) => this.aUsuario(id, evento, payload));
  }

  aTodos(evento: string, payload: any) {
    this.server?.emit(evento, payload);
  }
}
