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
    origin: ['http://localhost:3000', 'http://localhost:3001'],
    credentials: true,
  },
  transports: ['websocket'],
})
export class AsistenciaGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer() server: Server;

  constructor(
    private readonly jwtService: JwtService,
    private readonly asistenciaService: AsistenciaService,
    // ✅ NUEVO: puente hacia /estadisticas (panel admin en vivo)
    private readonly estadisticasGateway: EstadisticasGateway,
  ) {}

  afterInit() {
    console.log('[AsistenciaGateway] Inicializado');
    this.server.use((socket: Socket, next) => {
      try {
        const rawCookies = socket.handshake.headers.cookie;
        if (!rawCookies) return next(new Error('Sin cookies'));
        const cookies = Object.fromEntries(
          rawCookies.split(';').map((c) => {
            const [key, ...rest] = c.trim().split('=');
            return [key, rest.join('=')];
          }),
        );
        const token = cookies.token;
        if (!token) return next(new Error('Token no encontrado'));
        const payload = this.jwtService.verify(token);
        (socket as any).user = payload;
        next();
      } catch (error) {
        next(new Error('Token inválido'));
      }
    });
  }

  handleConnection(client: Socket) {
    console.log(`[Asistencia] Conectado: ${(client as any).user?.usuario}`);
  }

  handleDisconnect(client: Socket) {
    console.log(`[Asistencia] Desconectado: ${(client as any).user?.usuario}`);
  }

  // ✅ Método público: lo usa el CONTROLLER (REST y cron) para avisar a todos
  notificarCambio(tipo: string, idEmpleado: bigint, registro?: any) {
    this.server.emit('asistencia:cambio', {
      id_empleado: idEmpleado.toString(),
      tipo,
      registro: registro ?? null,
      timestamp: new Date().toISOString(),
    });
    // ✅✅ PUENTE: avisa también al namespace /estadisticas para que el
    //    calendario del admin se refresque sin F5 cuando alguien marca.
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
    try {
      const registro = await this.asistenciaService.registrarTiempo(
        BigInt(user.id),
        payload.tipo,
      );
      // respuesta al que marcó
      client.emit('asistencia:registro_actualizado', {
        id_empleado: user.id,
        tipo: payload.tipo,
        registro,
      });
      // ✅ aviso al resto + puente a estadísticas (antes solo broadcast local)
      this.notificarCambio(payload.tipo, BigInt(user.id), registro);
      return { ok: true };
    } catch (error) {
      client.emit('asistencia:error', { mensaje: (error as Error).message });
      return { ok: false, error: (error as Error).message };
    }
  }
}
