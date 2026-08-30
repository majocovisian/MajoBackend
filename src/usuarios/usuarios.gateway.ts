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
export class PerfilGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  handleConnection(client: Socket) {
    console.log(`[WS Perfil] Cliente conectado: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    console.log(`[WS Perfil] Cliente desconectado: ${client.id}`);
  }

  notificarCambioPerfil(action: 'UPDATE' | 'FOTO_UPDATE', payload: any) {
    this.server.emit('perfil_actualizado', { action, payload });
  }
}
