import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

@WebSocketGateway({
  namespace: '/catalogos', // ✅ Mantenemos esto para que coincida con el frontend
  cors: {
    origin: (
      process.env.CORS_ORIGINS || 'http://localhost:3000,http://localhost:3001'
    )
      .split(',')
      .map((s) => s.trim()),
    credentials: true,
  },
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
