// src/asistencia/asistencia.gateway.ts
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
import { AsistenciaService } from './asistencia.service';
import { EstadisticasGateway } from '../estadisticas/estadisticas.gateway';
import { TipoMarca } from './dto/registrar-tiempo.dto';

@WebSocketGateway({
  namespace: '/asistencia',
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
export class AsistenciaGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server: Server;

  constructor(
    private readonly jwtService: JwtService,
    private readonly asistenciaService: AsistenciaService,
    private readonly estadisticasGateway: EstadisticasGateway,
  ) { }

  afterInit() {
    console.log('[AsistenciaGateway] Inicializado');
    this.server.use((socket: Socket, next) => {
      try {
        // ✅ Token desde cookie "token", handshake.auth o query (el que exista)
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

        if (!token) {
          console.warn('[AsistenciaGateway] ⚠️ socket sin token');
          return next(new Error('Token no encontrado'));
        }

        const payload = this.jwtService.verify(token);
        (socket as any).user = payload;
        next();
      } catch (error) {
        console.warn('[AsistenciaGateway] ⚠️ token inválido');
        next(new Error('Token inválido'));
      }
    });
  }

  handleConnection(client: Socket) {
    const u = (client as any).user;
    console.log(`[Asistencia] ✅ Conectado: ${u?.usuario ?? u?.id ?? 'sin-user'}`);
  }

  handleDisconnect(client: Socket) {
    const u = (client as any).user;
    console.log(`[Asistencia] Desconectado: ${u?.usuario ?? u?.id ?? 'sin-user'}`);
  }

  /** Lo usa el controller (REST/cron) para avisar a todos */
  notificarCambio(tipo: string, idEmpleado: bigint, registro?: any) {
    this.server.emit('asistencia:cambio', {
      id_empleado: idEmpleado.toString(),
      tipo,
      registro: registro ?? null,
      timestamp: new Date().toISOString(),
    });
    try {
      this.estadisticasGateway.notificarRegistro('actualizado', {
        id_empleado: idEmpleado.toString(),
        tipo,
        fechaKey: registro?.fecha
          ? new Date(registro.fecha).toISOString().slice(0, 10)
          : null,
      });
    } catch (e) {
      console.error('[AsistenciaGateway] fallo puente estadisticas:', e);
    }
  }

  @SubscribeMessage('asistencia:registrar')
  async handleRegistrar(client: Socket, payload: { tipo: TipoMarca }) {
    const user = (client as any).user;
    const idRaw = user?.id ?? user?.id_empleado ?? user?.sub;
    console.log('[Asistencia] 📥 registrar solicitado →', {
      usuario: user?.usuario,
      id: idRaw,
      tipo: payload?.tipo,
    });
    try {
      if (!idRaw) throw new Error('JWT sin id de empleado');
      const registro = await this.asistenciaService.registrarTiempo(
        BigInt(idRaw),
        payload.tipo,
      );
      // respuesta al que marcó
      client.emit('asistencia:registro_actualizado', {
        id_empleado: String(idRaw),
        tipo: payload.tipo,
        registro,
      });
      // aviso al resto + puente al panel admin
      this.notificarCambio(payload.tipo, BigInt(idRaw), registro);
      return { ok: true };
    } catch (error) {
      const mensaje = (error as Error).message;
      console.error('[Asistencia] ❌ error al registrar:', mensaje);
      client.emit('asistencia:error', { mensaje });
      return { ok: false, error: mensaje };
    }
  }
}