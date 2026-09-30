import { WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server } from 'socket.io';

@WebSocketGateway({
  namespace: "/estadisticas",
  cors: {
    origin: (origin: string, callback: (err: Error | null, allow?: boolean) => void) => {
      const allowedOrigins = process.env.CORS_ORIGINS?.split(',') || [];
      if (process.env.NODE_ENV === 'development' && origin?.includes('localhost')) return callback(null, true);
      if (origin && allowedOrigins.includes(origin)) return callback(null, true);
      if (!origin) return callback(null, true);
      return callback(null, false);
    },
    credentials: true,
  },
  transports: ['websocket', 'polling'], 
})

export class EstadisticasGateway {
  @WebSocketServer() server: Server;

  // Evento unificado que escuchan las pantallas de estadísticas, asistencia y
  // dashboard: { tipo, payload }. Se emite junto a los eventos específicos.
  private emitirRegistro(tipo: 'actualizado' | 'eliminado', payload: any) {
    this.server.emit('estadisticas:registro', { tipo, payload });
  }

  notificarRegistroActualizado(payload: any) {
    this.server.emit('estadistica:actualizada', payload);
    this.emitirRegistro('actualizado', payload);
  }

  notificarRegistroEliminado(payload: any) {
    this.server.emit('estadistica:eliminada', payload);
    this.emitirRegistro('eliminado', payload);
  }

  notificarRegistro(tipo: string, payload: any) {
    if (tipo === 'actualizado') this.notificarRegistroActualizado(payload);
    else if (tipo === 'eliminado') this.notificarRegistroEliminado(payload);
  }
}
