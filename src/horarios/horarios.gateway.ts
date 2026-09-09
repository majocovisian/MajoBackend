import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

@WebSocketGateway({
  namespace: '/horarios',
  cors: {
    origin: ['https://api.majocovisian.es', 'https://app.majocovisian.es'],
    credentials: true,
  },
})
export class HorariosGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  handleConnection(client: Socket) {
    // cliente conectado a /horarios
  }

  handleDisconnect(client: Socket) {
    // cliente desconectado
  }

  // Lo llama el service después de cada create/update/toggle
  notificarCambio(tipo: 'creado' | 'actualizado' | 'estado', horario: any) {
    this.server?.emit('horarios:actualizado', {
      tipo,
      horario,
      fecha: new Date().toISOString(),
    });
  }
}
