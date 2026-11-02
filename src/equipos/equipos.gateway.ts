import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { Server, Socket } from 'socket.io';

@WebSocketGateway({
  namespace: "/equipos",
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

export class EquiposGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(EquiposGateway.name);

  handleConnection(client: Socket) {
    this.logger.log(`Cliente conectado: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Cliente desconectado: ${client.id}`);
  }

  notificarEquipoCreado(equipo: any) {
    this.server.emit('equipo:creado', equipo);
  }

  notificarEquipoActualizado(equipo: any) {
    this.server.emit('equipo:actualizado', equipo);
  }

  notificarEquipoEliminado(id: string) {
    this.server.emit('equipo:eliminado', { id });
  }

  notificarEquiposFusionados(grupo: any) {
    this.server.emit('equipo:fusionado', grupo);
  }

  notificarGrupoActualizado(grupo: any) {
    this.server.emit('grupo:actualizado', grupo);
  }

  notificarGrupoEliminado(id: string) {
    this.server.emit('grupo:eliminado', { id });
  }
}
