import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

@WebSocketGateway({
  namespace: '/feriados',
  cors: {
    origin: ['https://api.majocovisian.es', 'https://app.majocovisian.es'],
    credentials: true,
  },
})
export class FeriadosGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  handleConnection(client: Socket) {}

  handleDisconnect(client: Socket) {}

  // Lo llama el service tras crear/editar/eliminar → todos los calendarios se pintan al instante
  notificarCambio(tipo: 'creado' | 'actualizado' | 'eliminado', feriado: any) {
    this.server?.emit('feriados:actualizado', {
      tipo,
      feriado,
      fecha: new Date().toISOString(),
    });
  }
}
