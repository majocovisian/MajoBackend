import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';

// Gateway de Socket.IO para comisiones en tiempo real.
@WebSocketGateway({
  cors: {
    origin: ['http://localhost:3001'],
    credentials: true,
  },
  // Forzamos solo websocket para evitar problemas con polling y cookies
  transports: ['websocket'],
})
export class ComisionGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  constructor(private jwtService: JwtService) {}

  afterInit() {
    console.log('Socket.IO Gateway inicializado');

    // Middleware de autenticación que corre antes de aceptar la conexión.
    this.server.use((socket: Socket, next) => {
      try {
        // Las cookies vienen en el header del handshake
        const rawCookies = socket.handshake.headers.cookie;

        if (!rawCookies) {
          console.warn('Socket rechazado: sin cookies');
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
          console.warn('Socket rechazado: token no encontrado en cookies');
          console.log('Cookies disponibles:', Object.keys(cookies));
          return next(new Error('Token no encontrado en cookies'));
        }

        // Verificamos el JWT con la misma clave secreta del auth REST
        const payload = this.jwtService.verify(token);
        (socket as any).user = payload;

        console.log(`Socket autenticado: ${payload.usuario}`);
        next();
      } catch (error) {
        console.error(
          'Socket rechazado: token inválido',
          (error as Error).message,
        );
        next(new Error('Token inválido o expirado'));
      }
    });
  }

  handleConnection(client: Socket) {
    const user = (client as any).user;
    console.log(`Cliente conectado: ${user?.usuario} (rol: ${user?.rol})`);
  }

  handleDisconnect(client: Socket) {
    console.log(`Cliente desconectado: ${(client as any).user?.usuario}`);
  }

  // Emite a todos los clientes que una venta fue creada
  notificarVentaCreada(venta: any) {
    this.server.emit('comision:creada', venta);
  }

  // Emite a todos los clientes que una venta fue actualizada
  notificarVentaActualizada(venta: any) {
    this.server.emit('comision:actualizada', venta);
  }

  notificarVentaEliminada(venta: any) {
    this.server.emit('comision:eliminada', venta);
  }
}
