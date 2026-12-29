import { WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server } from 'socket.io';

@WebSocketGateway({
  namespace: '/ventas',
  cors: {
    origin: (
      origin: string,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      const permitidos = process.env.CORS_ORIGINS?.split(',') || [];
      if (
        !origin ||
        permitidos.includes(origin) ||
        (process.env.NODE_ENV === 'development' && origin.includes('localhost'))
      ) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
  },
  transports: ['websocket', 'polling'],
})
export class VentasGateway {
  @WebSocketServer()
  server: Server;

  avisarCambio() {
    this.server?.emit('ventas:cambio');
  }

  /** Cambió una plantilla o un permiso. */
  avisarTablas() {
    this.server?.emit('ventas:tablas');
  }

  avisarCatalogos() {
    this.server?.emit('ventas:catalogos');
    this.avisarCambio();
  }

  avisarFilas(idTabla: number) {
    this.server?.emit('ventas:filas', idTabla);
  }
}
