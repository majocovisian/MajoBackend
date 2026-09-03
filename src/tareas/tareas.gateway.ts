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
export class TareasGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  handleConnection(client: Socket) {
    console.log(`[WS Tareas] Cliente conectado: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    console.log(`[WS Tareas] Cliente desconectado: ${client.id}`);
  }

  // Notificación global en tiempo real
  notificarCambio(action: 'INSERT' | 'UPDATE' | 'DELETE', tarea: any) {
    this.server.emit('tarea_actualizada', { action, tarea });
  }

  notificarNotificacion(
    tipo: 'asignada' | 'iniciada' | 'entregada' | 'aprobada' | 'rechazada',
    tarea: any,
    destinatarioId: number | string,
  ) {
    this.server.emit('tarea_notificacion', {
      tipo,
      destinatarioId: String(destinatarioId),
      tarea,
    });
  }
}
