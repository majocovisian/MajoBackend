import { WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server } from 'socket.io';

@WebSocketGateway({
  namespace: '/catalogos',
  cors: {
    origin: (
      process.env.CORS_ORIGINS || 'http://localhost:3000,http://localhost:3001'
    )
      .split(',')
      .map((s) => s.trim()),
    credentials: true,
  },
})
export class CatalogosGateway {
  @WebSocketServer()
  server: Server;

  notificarCambio(
    catalogo: string,
    tipo: 'creado' | 'actualizado' | 'eliminado',
    payload: any,
  ) {
    this.server?.emit('catalogo:actualizado', {
      catalogo,
      tipo,
      payload,
      fecha: new Date().toISOString(),
    });
  }
}
