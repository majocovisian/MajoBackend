// src/banos/bano.gateway.ts
import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { BanosService } from './banos.service';
import { Inject, forwardRef } from '@nestjs/common';

@WebSocketGateway({
  namespace: '/banos',
  cors: {
    origin: ['http://localhost:3000', 'http://localhost:3001'],
    credentials: true,
  },
  transports: ['websocket'],
})
export class BanoGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  constructor(
    private readonly jwtService: JwtService,
    @Inject(forwardRef(() => BanosService))
    private readonly banosService: BanosService,
  ) {}

  afterInit() {
    console.log('[BanoGateway] Inicializado');
    this.server.use((socket: Socket, next) => {
      try {
        const rawCookies = socket.handshake.headers.cookie;
        if (!rawCookies) {
          return next(new Error('Sin cookies'));
        }
        const cookies = Object.fromEntries(
          rawCookies.split(';').map((c) => {
            const [key, ...rest] = c.trim().split('=');
            return [key, rest.join('=')];
          }),
        );
        const token = cookies.token;
        if (!token) {
          return next(new Error('Token no encontrado'));
        }
        const payload = this.jwtService.verify(token);
        (socket as any).user = payload;
        next();
      } catch (error) {
        next(new Error('Token inválido'));
      }
    });
  }

  handleConnection(client: Socket) {
    console.log(`[Bano] Conectado: ${(client as any).user?.usuario}`);
  }

  handleDisconnect(client: Socket) {
    console.log(`[Bano] Desconectado: ${(client as any).user?.usuario}`);
  }

  // ✅ El service emite 'bano:actualizado' a TODOS; aquí solo respuesta + error
  @SubscribeMessage('bano:ocupar')
  async handleOcupar(client: Socket, payload: { id_bano: string }) {
    const user = (client as any).user;
    try {
      const resultado = await this.banosService.ocuparBano(
        BigInt(payload.id_bano),
        BigInt(user.id),
      );
      return { ok: true, resultado };
    } catch (error) {
      client.emit('bano:error', { mensaje: (error as Error).message });
      return { ok: false, error: (error as Error).message };
    }
  }

  @SubscribeMessage('bano:liberar')
  async handleLiberar(client: Socket) {
    const user = (client as any).user;
    try {
      const resultado = await this.banosService.liberarBano(BigInt(user.id));
      return { ok: true, resultado };
    } catch (error) {
      client.emit('bano:error', { mensaje: (error as Error).message });
      return { ok: false, error: (error as Error).message };
    }
  }
}
