import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

@WebSocketGateway({
  cors: { origin: '*' },
})
export class EquiposGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  handleConnection(client: Socket) {
    console.log(`[WS Equipos] Cliente conectado: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    console.log(`[WS Equipos] Cliente desconectado: ${client.id}`);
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
