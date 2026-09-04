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
export class JustificacionesGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  handleConnection(client: Socket) {
    console.log(`[WS Justificaciones] Cliente conectado: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    console.log(`[WS Justificaciones] Cliente desconectado: ${client.id}`);
  }

  notificarCreada(justificacion: any) {
    this.server.emit('justificacion:creada', justificacion);
  }

  notificarActualizada(justificacion: any) {
    this.server.emit('justificacion:actualizada', justificacion);
  }

  notificarEliminada(id: any) {
    this.server.emit('justificacion:eliminada', id);
  }

  notificarNotificacion(
    tipo: 'subida' | 'aprobada' | 'rechazada',
    justificacion: any,
    destinatarioId: string | number,
  ) {
    this.server.emit('justificacion:notificacion', {
      tipo,
      destinatarioId: String(destinatarioId),
      justificacion,
    });
  }
}
