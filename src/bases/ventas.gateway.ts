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
}
