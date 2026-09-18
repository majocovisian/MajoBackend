import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  ConnectedSocket,
  MessageBody,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import {
  Inject,
  forwardRef,
  Logger,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ChatService } from './chat.service';
import { CrearMensajeDto } from './dto/crear-mensaje.dto';
import {
  ActualizarMensajePayloadDto,
  MarcarLeidoDto,
  EscribiendoDto,
  EliminarConversacionDto,
} from './dto/socket-payloads.dto';
import { PrismaService } from '../prisma/prisma.service';
import { serializarBigInt } from '../common/utils/bigint.util';

@WebSocketGateway({
  namespace: '/chat',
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
// ✅ El ValidationPipe global de main.ts solo corre sobre controladores
// REST - los gateways de WebSocket necesitan el suyo propio, si no los
// DTOs de los @MessageBody() nunca se validan (ver Honesty note en el
// chat con el usuario). whitelist+forbidNonWhitelisted además tira
// cualquier campo extra que mande el cliente.
@UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server: Server;
  private readonly logger = new Logger(ChatGateway.name);

  // Rate limiting simple en memoria por usuario. No sustituye a un límite
  // real a nivel de infraestructura si algún día hay varias instancias del
  // backend, pero corta el caso más común: un cliente (bug o intencional)
  // metiendo eventos en loop.
  private readonly historialEventos = new Map<string, number[]>();

  // Presencia en memoria (mismo criterio que el rate limiting: no sirve
  // multi-instancia, pero es lo consistente con el resto del gateway).
  // idEmpleado -> ids de sockets abiertos (varias pestañas/dispositivos
  // cuentan como un solo usuario "en línea").
  private readonly usuariosConectados = new Map<number, Set<string>>();
  // idEmpleado -> última vez que se quedó sin sockets abiertos. Fallback
  // para "visto por última vez" cuando el usuario está offline y no se ha
  // reconectado desde que arrancó esta instancia (ahí el frontend cae a
  // ultimo_login).
  private readonly ultimaConexion = new Map<number, Date>();

  constructor(
    private jwtService: JwtService,
    @Inject(forwardRef(() => ChatService))
    private chatService: ChatService,
    private prisma: PrismaService,
  ) { }

  async handleConnection(client: Socket) {
    try {
      const token =
        client.handshake.auth.token || (client.handshake.query.token as string);

      if (!token) {
        this.logger.warn('Conexión rechazada: sin token');
        client.disconnect(true);
        return;
      }

      // Validar JWT usando la misma clave secreta que AuthModule
      const payload = this.jwtService.verify(token);
      const idEmpleado = Number(payload.id_empleado || payload.id);

      if (!idEmpleado) {
        this.logger.warn('Conexión rechazada: token sin ID válido');
        client.disconnect(true);
        return;
      }

      // Unir automáticamente a sala privada del usuario
      client.join(`user_${idEmpleado}`);

      // Guardar ID en datos del socket para uso posterior
      (client as any).userId = idEmpleado;

      // Presencia: registrar este socket como una pestaña/dispositivo más
      // de idEmpleado. Si ya tenía otras pestañas abiertas no es una nueva
      // conexión desde cero, así que no volvemos a avisar "se conectó".
      const yaEstabaConectado = this.usuariosConectados.has(idEmpleado);
      if (!yaEstabaConectado) {
        this.usuariosConectados.set(idEmpleado, new Set());
      }
      this.usuariosConectados.get(idEmpleado)!.add(client.id);
      this.ultimaConexion.delete(idEmpleado);

      // Snapshot inicial SOLO para el cliente que se acaba de conectar: sin
      // esto, quien abre el chat no ve en línea a nadie que ya estuviera
      // conectado antes, porque "usuario_conectado" ya se emitió en el
      // pasado y este cliente no estaba para recibirlo.
      client.emit('usuarios_en_linea_inicial', {
        ids: Array.from(this.usuariosConectados.keys()).filter(
          (id) => id !== idEmpleado,
        ),
      });

      if (!yaEstabaConectado) {
        this.server.emit('usuario_conectado', { idEmpleado });
      }

      this.logger.log(`Usuario ${idEmpleado} autenticado y conectado a user_${idEmpleado}`);
    } catch (error: unknown) {
      const errorName = error instanceof Error ? error.name : '';
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      const reason =
        errorName === 'TokenExpiredError' ? 'token_expired' : 'invalid_token';
      this.logger.error(`Error de autenticación (${reason}): ${errorMessage}`);
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    const idEmpleado = (client as any).userId;
    this.historialEventos.delete(`${idEmpleado}`);
    this.logger.log(`Cliente desconectado: ${client.id}`);

    if (!idEmpleado) return;

    const sockets = this.usuariosConectados.get(idEmpleado);
    if (!sockets) return;
    sockets.delete(client.id);

    // Solo avisamos "se desconectó" cuando cerró la ÚLTIMA pestaña/sesión
    // activa - si todavía tiene otra abierta, para el resto sigue en línea.
    if (sockets.size === 0) {
      this.usuariosConectados.delete(idEmpleado);
      const ahora = new Date();
      this.ultimaConexion.set(idEmpleado, ahora);
      this.server.emit('usuario_desconectado', {
        idEmpleado,
        ultimaConexion: ahora.toISOString(),
      });
    }
  }

  /**
   * Emite evento SOLO a la sala específica del usuario
   */
  private emitirAUsuario(idEmpleado: number, evento: string, data: any) {
    try {
      this.server.to(`user_${idEmpleado}`).emit(evento, serializarBigInt(data));
    } catch (error: any) {
      this.logger.error(`Error emitiendo a usuario ${idEmpleado}: ${error.message}`);
    }
  }

  /**
   * true si el usuario superó `maxEventos` en los últimos `ventanaMs` para
   * la `clave` dada (un evento se cuenta aparte por tipo, para que spamear
   * "escribiendo" no consuma el cupo de "enviar_mensaje").
   */
  private estaLimitado(
    userId: number,
    clave: string,
    maxEventos: number,
    ventanaMs: number,
  ): boolean {
    const llave = `${userId}:${clave}`;
    const ahora = Date.now();
    const previos = (this.historialEventos.get(llave) ?? []).filter(
      (t) => ahora - t < ventanaMs,
    );
    if (previos.length >= maxEventos) {
      this.historialEventos.set(llave, previos);
      return true;
    }
    previos.push(ahora);
    this.historialEventos.set(llave, previos);
    return false;
  }

  @SubscribeMessage('enviar_mensaje')
  async manejarEnviarMensaje(
    @ConnectedSocket() client: Socket,
    @MessageBody() dto: CrearMensajeDto, // ✅ Ya NO necesita idEmpleado
  ) {
    const userId = (client as any).userId;

    if (!userId) {
      return { status: 'error', message: 'No autenticado' };
    }

    if (this.estaLimitado(userId, 'enviar_mensaje', 20, 10_000)) {
      return {
        status: 'error',
        message: 'Estás enviando mensajes muy rápido. Esperá un momento.',
      };
    }

    if (!dto?.id_conversacion) {
      return { status: 'error', message: 'id_conversacion es requerido' };
    }

    try {
      const mensaje = await this.chatService.enviarMensaje(dto, userId);

      // Obtener participantes activos y enviar solo a ellos
      const participantes = await this.prisma.chat_participante.findMany({
        where: {
          id_conversacion: this.toBigInt(dto.id_conversacion),
          activo: true,
        },
        select: { id_empleado: true },
      });

      participantes.forEach((part) => {
        this.emitirAUsuario(Number(part.id_empleado), 'nuevo_mensaje', mensaje);
      });

      return { status: 'ok', mensaje };
    } catch (error: any) {
      this.logger.error(`Error en enviar_mensaje: ${error.message}`);
      return { status: 'error', message: error.message };
    }
  }

  @SubscribeMessage('actualizar_mensaje')
  async manejarActualizarMensaje(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: ActualizarMensajePayloadDto,
  ) {
    const userId = (client as any).userId;
    if (!userId) return { status: 'error', message: 'No autenticado' };

    try {
      const mensaje = await this.chatService.actualizarMensaje(
        data.id_mensaje,
        data.datos,
        userId,
      );

      // Emitir a todos los participantes de esa conversación
      const msg = await this.prisma.chat_mensaje.findUnique({
        where: { id: this.toBigInt(data.id_mensaje) },
        select: { id_conversacion: true },
      });

      if (msg) {
        const participantes = await this.prisma.chat_participante.findMany({
          where: { id_conversacion: msg.id_conversacion, activo: true },
          select: { id_empleado: true },
        });
        participantes.forEach((part) => {
          this.emitirAUsuario(
            Number(part.id_empleado),
            'mensaje_actualizado',
            mensaje,
          );
        });
      }

      return { status: 'ok', mensaje };
    } catch (error: any) {
      return { status: 'error', message: error.message };
    }
  }

  @SubscribeMessage('marcar_leido')
  async manejarMarcarLeido(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: MarcarLeidoDto,
  ) {
    const userId = (client as any).userId;
    if (!userId) return;

    await this.chatService.marcarComoLeido(
      data.id_conversacion,
      data.id_mensaje,
      userId,
    );

    // Notificar a otros participantes
    const participantes = await this.prisma.chat_participante.findMany({
      where: {
        id_conversacion: this.toBigInt(data.id_conversacion),
        activo: true,
        id_empleado: { not: this.toBigInt(userId) },
      },
      select: { id_empleado: true },
    });

    participantes.forEach((part) => {
      this.emitirAUsuario(Number(part.id_empleado), 'mensaje_leido', {
        id_conversacion: data.id_conversacion,
        id_mensaje: data.id_mensaje,
        id_empleado: userId,
      });
    });
  }

  @SubscribeMessage('escribiendo')
  async manejarEscribiendo(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: EscribiendoDto,
  ) {
    const userId = (client as any).userId;
    if (!userId) return;

    if (this.estaLimitado(userId, 'escribiendo', 10, 10_000)) return;

    // Enviar a otros participantes (no a sí mismo)
    const participantes = await this.prisma.chat_participante.findMany({
      where: {
        id_conversacion: this.toBigInt(data.id_conversacion),
        activo: true,
        id_empleado: { not: this.toBigInt(userId) },
      },
      select: { id_empleado: true },
    });

    participantes.forEach((part) => {
      this.emitirAUsuario(Number(part.id_empleado), 'usuario_escribiendo', {
        idEmpleado: userId,
        id_conversacion: data.id_conversacion,
      });
    });
  }

  // ⚠️ Deshabilitado a propósito: las reacciones no van en el chat por
  // ahora. Se dejan los listeners para responder con un error explícito en
  // vez de dejar al cliente esperando un ack que nunca llega.
  @SubscribeMessage('agregar_reaccion')
  async manejarAgregarReaccion() {
    return { status: 'error', message: 'Las reacciones no están disponibles' };
  }

  @SubscribeMessage('quitar_reaccion')
  async manejarQuitarReaccion() {
    return { status: 'error', message: 'Las reacciones no están disponibles' };
  }

  @SubscribeMessage('eliminar_conversacion_para_mi')
  async manejarEliminarConversacionParaMi(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: EliminarConversacionDto,
  ) {
    const userId = (client as any).userId;
    if (!userId) return { status: 'error', message: 'No autenticado' };

    try {
      await this.chatService.eliminarConversacionParaMi(
        data.id_conversacion,
        userId,
      );
      this.emitirAUsuario(userId, 'conversacion_eliminada', {
        id_conversacion: data.id_conversacion,
        id_empleado: userId,
        paraTodos: false,
      });
      return { status: 'ok' };
    } catch (error: any) {
      return { status: 'error', message: error.message };
    }
  }

  @SubscribeMessage('eliminar_conversacion_para_todos')
  async manejarEliminarConversacionParaTodos(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: EliminarConversacionDto,
  ) {
    const userId = (client as any).userId;
    if (!userId) return { status: 'error', message: 'No autenticado' };

    try {
      await this.chatService.eliminarConversacionParaTodos(
        data.id_conversacion,
        userId,
      );

      // Ahora es un ocultamiento, no un borrado real: avisamos solo a los
      // participantes de esa conversación, no a todo el que esté conectado.
      const participantes = await this.prisma.chat_participante.findMany({
        where: {
          id_conversacion: this.toBigInt(data.id_conversacion),
          activo: true,
        },
        select: { id_empleado: true },
      });
      participantes.forEach((part) => {
        this.emitirAUsuario(Number(part.id_empleado), 'conversacion_eliminada', {
          id_conversacion: data.id_conversacion,
          paraTodos: true,
        });
      });

      return { status: 'ok' };
    } catch (error: any) {
      return { status: 'error', message: error.message };
    }
  }

  emitirCambioPermiso(idEmpleado: number, permitido: boolean) {
    this.emitirAUsuario(idEmpleado, 'permiso_admin_actualizado', {
      idEmpleado,
      permitido,
    });
  }

  emitirConversacionOcultaParaEmpleado(
    idConversacion: number,
    idEmpleado: number,
  ) {
    this.emitirAUsuario(idEmpleado, 'conversacion_eliminada', {
      id_conversacion: idConversacion,
      id_empleado: idEmpleado,
      paraTodos: false,
    });
  }

  /** Grupo borrado de la BD: avisamos a cada participante para que lo
   * saquen de su lista igual que un "eliminar para todos" normal. */
  emitirGrupoEliminado(idConversacion: number, idsEmpleados: number[]) {
    idsEmpleados.forEach((idEmpleado) => {
      this.emitirAUsuario(idEmpleado, 'conversacion_eliminada', {
        id_conversacion: idConversacion,
        paraTodos: true,
      });
    });
  }

  /** Alguien fue agregado a un grupo: si tiene la app abierta, le avisamos
   * para que refresque su lista de conversaciones y le aparezca al toque. */
  emitirAgregadoAConversacion(idEmpleado: number, idConversacion: number) {
    this.emitirAUsuario(idEmpleado, 'agregado_a_conversacion', {
      id_conversacion: idConversacion,
    });
  }

  /** true si el usuario tiene al menos un socket abierto ahora mismo. */
  estaConectado(idEmpleado: number): boolean {
    return this.usuariosConectados.has(idEmpleado);
  }

  /** Última vez que se quedó sin sockets abiertos desde que esta instancia
   * arrancó. null si nunca se desconectó estando esta instancia arriba (el
   * llamador debe caer a `ultimo_login` de la BD como aproximación). */
  obtenerUltimaConexion(idEmpleado: number): Date | null {
    return this.ultimaConexion.get(idEmpleado) ?? null;
  }

  private toBigInt(value: number | string): bigint {
    return BigInt(Number(value));
  }
}
