import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';

const SALA_ADMIN = 'tareas_admin';
const salaUsuario = (id: number | string) => `tareas_user_${id}`;

@WebSocketGateway({
  namespace: "/tareas",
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
export class TareasGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  constructor(private readonly jwtService: JwtService) { }

  // Cada socket entra solo a su sala personal (y a la de admins si lo es):
  // así los eventos llegan únicamente a quienes corresponden.
  handleConnection(client: Socket) {
    try {
      const token =
        client.handshake.auth?.token || (client.handshake.query?.token as string);
      if (!token) {
        client.disconnect(true);
        return;
      }
      const payload: any = this.jwtService.verify(token);
      const id = Number(payload.id ?? payload.id_empleado);
      if (!id) {
        client.disconnect(true);
        return;
      }
      client.join(salaUsuario(id));
      if (String(payload.rol ?? '').toLowerCase().includes('admin')) {
        client.join(SALA_ADMIN);
      }
    } catch {
      client.disconnect(true);
    }
  }

  handleDisconnect(_client: Socket) { }

  // Destinatarios de un cambio: el asignado, el creador y los administradores.
  notificarCambio(
    action: 'INSERT' | 'UPDATE' | 'DELETE',
    tarea: any,
  ) {
    const salas = new Set<string>([SALA_ADMIN]);
    if (tarea?.idEmpleado != null) salas.add(salaUsuario(tarea.idEmpleado));
    if (tarea?.idCreador != null) salas.add(salaUsuario(tarea.idCreador));
    this.server.to([...salas]).emit('tarea_actualizada', { action, tarea });
  }

  // Notificación dirigida solo al usuario destinatario.
  notificarNotificacion(
    tipo: 'asignada' | 'iniciada' | 'entregada' | 'aprobada' | 'rechazada',
    tarea: any,
    destinatarioId: number | string,
  ) {
    this.server.to(salaUsuario(destinatarioId)).emit('tarea_notificacion', {
      tipo,
      destinatarioId: String(destinatarioId),
      tarea,
    });
  }
}
