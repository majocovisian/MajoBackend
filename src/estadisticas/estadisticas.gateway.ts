import { WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server } from 'socket.io';

// ✅ FIX: orígenes CORS configurables por entorno (antes hardcodeado a localhost)
@WebSocketGateway({
  namespace: '/estadisticas',
  cors: {
    origin: (
      process.env.CORS_ORIGINS || 'http://localhost:3000,http://localhost:3001'
    )
      .split(',')
      .map((s) => s.trim()),
    credentials: true,
  },
})
export class EstadisticasGateway {
  @WebSocketServer()
  server: Server;

  notificarRegistro(tipo: 'actualizado' | 'eliminado', payload: any) {
    this.server?.emit('estadisticas:registro', {
      tipo,
      payload,
      fecha: new Date().toISOString(),
    });
  }
}
