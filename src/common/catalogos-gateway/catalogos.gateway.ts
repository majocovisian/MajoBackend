import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

@WebSocketGateway({
  namespace: "/catalogos",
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

export class CatalogosGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  // ✅ Agregado: Igual que en TareasGateway
  handleConnection(client: Socket) {
    console.log(`[WS Catalogos] Cliente conectado: ${client.id}`);
  }

  // ✅ Agregado: Igual que en TareasGateway
  handleDisconnect(client: Socket) {
    console.log(`[WS Catalogos] Cliente desconectado: ${client.id}`);
  }

  notificarCambio(
    catalogo: string,
    tipo: 'creado' | 'actualizado' | 'eliminado',
    payload: any,
  ) {
    this.server?.emit('catalogo:actualizado', {
      catalogo,
      tipo,
      payload,
    });
  }
}
