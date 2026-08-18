import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';

// Gateway de Socket.IO para justificaciones en tiempo real
@WebSocketGateway({
  namespace: '/justificaciones',
  cors: {
    // 👇 CORRECCIÓN: Permitimos cualquier origen en desarrollo para evitar bloqueos
    origin: '*',
    credentials: true,
  },
  // 👇 CORRECCIÓN: Añadimos 'polling' como fallback para evitar el error "closed before established"
  transports: ['websocket', 'polling'],
})
export class JustificacionesGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  constructor(private jwtService: JwtService) {}

  afterInit() {
    console.log('Socket.IO Justificaciones Gateway inicializado');

    // Middleware de autenticacion que corre antes de aceptar la conexion
    this.server.use((socket: Socket, next) => {
      try {
        const rawCookies = socket.handshake.headers.cookie;

        if (!rawCookies) {
          console.warn('Socket justificaciones rechazado: sin cookies');
          return next(new Error('Sin cookies de autenticación'));
        }

        // Parseo manual de cookies sin dependencias externas
        const cookies = Object.fromEntries(
          rawCookies.split(';').map((c) => {
            const [key, ...rest] = c.trim().split('=');
            return [key, rest.join('=')];
          }),
        );

        const token = cookies.token;

        if (!token) {
          console.warn('Socket justificaciones rechazado: token no encontrado');
          return next(new Error('Token no encontrado en cookies'));
        }

        const payload = this.jwtService.verify(token);
        (socket as any).user = payload;

        console.log(`Socket justificaciones autenticado: ${payload.usuario}`);
        next();
      } catch (error) {
        console.error(
          'Socket justificaciones rechazado: token inválido',
          (error as Error).message,
        );
        next(new Error('Token inválido o expirado'));
      }
    });
  }

  handleConnection(client: Socket) {
    const user = (client as any).user;
    console.log(
      `Cliente justificaciones conectado: ${user?.usuario} (rol: ${user?.rol})`,
    );
  }

  handleDisconnect(client: Socket) {
    console.log(
      `Cliente justificaciones desconectado: ${(client as any).user?.usuario}`,
    );
  }

  // Emite a todos los clientes que una justificacion fue creada
  notificarCreada(justificacion: any) {
    this.server.emit('justificacion:creada', justificacion);
  }

  // Emite a todos los clientes que una justificacion fue aprobada o rechazada
  notificarActualizada(justificacion: any) {
    this.server.emit('justificacion:actualizada', justificacion);
  }

  // Emite a todos los clientes que una justificacion fue eliminada (si se agrega borrado)
  notificarEliminada(id: any) {
    this.server.emit('justificacion:eliminada', id);
  }
}
