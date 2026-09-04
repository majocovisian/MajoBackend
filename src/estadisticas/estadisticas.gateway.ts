import { WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server } from 'socket.io';

@WebSocketGateway({
  namespace: '/estadisticas',
  cors: {
    origin: ['http://localhost:3000', 'http://localhost:3001'],
    credentials: true,
  },
})

export class EstadisticasGateway {
  @WebSocketServer() server: Server;

  notificarRegistroActualizado(payload: any) {
    this.server.emit('estadistica:actualizada', payload);
  }

  notificarRegistroEliminado(payload: any) {
    this.server.emit('estadistica:eliminada', payload);
  }

  notificarRegistro(tipo: string, payload: any) {
    if (tipo === 'actualizado') this.notificarRegistroActualizado(payload);
    else if (tipo === 'eliminado') this.notificarRegistroEliminado(payload);
  }
}
