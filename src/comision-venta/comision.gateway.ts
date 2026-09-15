import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { webSocket } from 'rxjs/webSocket';
import { Server, Socket } from 'socket.io';
import { transpileDeclaration } from 'typescript';

@WebSocketGateway({
  namespace: "/comision",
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

export class ComisionGateway
  implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  handleConnection(client: Socket) {
    console.log(`[WS Comisiones] Cliente conectado: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    console.log(`[WS Comisiones] Cliente desconectado: ${client.id}`);
  }

  // Estos nombres deben coincidir EXACTAMENTE con lo que escucha el frontend
  notificarVentaCreada(venta: any) {
    this.server.emit('comision:creada', venta);
  }

  notificarVentaActualizada(venta: any) {
    this.server.emit('comision:actualizada', venta);
  }

  notificarVentaEliminada(venta: any) {
    this.server.emit('comision:eliminada', venta);
  }
}
