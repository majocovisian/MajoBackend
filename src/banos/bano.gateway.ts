import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
} from '@nestjs/websockets';
import { Inject, forwardRef } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { BanosService } from './banos.service';

@WebSocketGateway({
  namespace: '/banos',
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
export class BanoGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server: Server;

  constructor(
    private readonly jwtService: JwtService,
    @Inject(forwardRef(() => BanosService))
    private readonly banosService: BanosService,
  ) { }

  afterInit() {
    console.log('[WS Baños] Gateway /banos inicializado');
    this.server.use((socket: Socket, next) => {
      try {
        let token: string | undefined;
        const rawCookies = socket.handshake.headers.cookie;
        if (rawCookies) {
          const cookies = Object.fromEntries(
            rawCookies.split(';').map((c) => {
              const [key, ...rest] = c.trim().split('=');
              return [key, rest.join('=')];
            }),
          );
          token = cookies.token;
        }
        if (!token) token = (socket.handshake.auth as any)?.token;
        if (!token) token = (socket.handshake.query as any)?.token as string;
        if (!token) return next(new Error('Token no encontrado'));
        const payload = this.jwtService.verify(token);
        (socket as any).user = payload;
        next();
      } catch {
        next(new Error('Token inválido'));
      }
    });
  }

  handleConnection(client: Socket) {
    const u = (client as any).user;
    console.log(`[WS Baños] ✅ Conectado: ${u?.usuario ?? client.id}`);
  }

  handleDisconnect(client: Socket) {
    console.log(`[WS Baños] Desconectado: ${client.id}`);
  }

  /** ✅ Emite en ambos eventos: empleados (bano:actualizado) y admin (banos:cambio) */
  notificarCambio(tipo: string, payload: any) {
    const data = { tipo, ...payload, timestamp: new Date().toISOString() };
    this.server.emit('bano:actualizado', data);
    this.server.emit('banos:cambio', data);
  }

  @SubscribeMessage('bano:ocupar')
  async handleOcupar(client: Socket, payload: { id_bano: string }) {
    const user = (client as any).user;
    const idEmpleado = user?.id_empleado ?? user?.id ?? user?.sub;
    const rolJwt: string = (user?.rol ?? '').toLowerCase().trim();
    try {
      if (!idEmpleado) throw new Error('JWT sin id de empleado');
      const res = await this.banosService.ocuparBano(
        BigInt(payload.id_bano),
        BigInt(idEmpleado),
        rolJwt,
      );
      return { ok: true, data: res };
    } catch (error) {
      return { ok: false, error: (error as Error).message };
    }
  }

  @SubscribeMessage('bano:liberar')
  async handleLiberar(client: Socket) {
    const user = (client as any).user;
    const idEmpleado = user?.id_empleado ?? user?.id ?? user?.sub;
    try {
      if (!idEmpleado) throw new Error('JWT sin id de empleado');
      const res = await this.banosService.liberarBano(BigInt(idEmpleado));
      return { ok: true, data: res };
    } catch (error) {
      return { ok: false, error: (error as Error).message };
    }
  }
}
