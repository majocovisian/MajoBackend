import { WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server } from 'socket.io';

@WebSocketGateway({
  namespace: '/horarios',
  cors: {
    origin: ['https://api.majocovisian.es', 'https://app.majocovisian.es'],
    credentials: true,
  },
})
export class HorariosGateway {
  @WebSocketServer()
  server: Server;

  notificarCambio(tipo: 'creado' | 'actualizado' | 'estado', horario: any) {
    this.server?.emit('horarios:actualizado', {
      tipo,
      horario,
      fecha: new Date().toISOString(),
    });
  }
}
