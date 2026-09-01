import {
  Injectable,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ChatGateway } from './chat.gateway';
import { Cron, CronExpression } from '@nestjs/schedule';

const BACKEND_URL = process.env.BACKEND_PUBLIC_URL ?? 'http://localhost:3000';

// Helper para convertir rutas relativas a absolutas
const toAbsolute = (p?: string | null) =>
  p
    ? p.startsWith('http')
      ? p
      : `${BACKEND_URL}${p.startsWith('/') ? '' : '/'}${p}`
    : '';

// Helper para formatear hora
const fmtHora = (d: Date) =>
  new Date(d).toLocaleTimeString('es-PE', {
    hour: '2-digit',
    minute: '2-digit',
  });

@Injectable()
export class ChatService {
  constructor(
    private prisma: PrismaService,
    private gateway: ChatGateway,
  ) { }

  // Limpieza automática de mensajes antiguos (7 días)
  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async limpiarMensajesAntiguos() {
    const hace7Dias = new Date();
    hace7Dias.setDate(hace7Dias.getDate() - 7);
    await this.prisma.chat_mensaje.deleteMany({
      where: { creado_en: { lt: hace7Dias } },
    });
  }

  private async getMiRol(userId: number): Promise<string> {
    const user = await this.prisma.usuario_detalle.findUnique({
      where: { id_empleado: BigInt(userId) },
      include: { rol: true },
    });
    return user?.rol?.nombre ?? 'Empleado';
  }

  private async getParticipantesIds(conversacionId: bigint): Promise<number[]> {
    const parts = await this.prisma.chat_participante.findMany({
      where: { id_conversacion: conversacionId },
      select: { id_empleado: true },
    });
    return parts.map((p) => Number(p.id_empleado));
  }

  private async ensureDirecta(me: bigint, otro: bigint) {
    const mias = await this.prisma.chat_conversacion.findMany({
      where: {
        tipo: 'directo',
        chat_participante: { some: { id_empleado: me } },
      },
      include: { chat_participante: true },
    });
    const found = mias.find((c) =>
      c.chat_participante.some((p) => p.id_empleado === otro),
    );
    if (found) return found;
    return this.prisma.chat_conversacion.create({
      data: {
        tipo: 'directo',
        chat_participante: {
          create: [{ id_empleado: me }, { id_empleado: otro }],
        },
      },
      include: { chat_participante: true },
    });
  }

  /**
   * OBTENER CONTACTOS (DIRECTORIO)
   * Lógica actualizada:
   * - Admin: Ve a todos.
   * - Supervisor: Ve a todos.
   * - Empleado: Ve a todos MENOS Admins (salvo permiso).
   */
  async getContactos(userId: number) {
    const [usuarios, permisos] = await Promise.all([
      this.prisma.usuario.findMany({
        where: { estado: 'activo' },
        include: {
          usuario_detalle: { include: { rol: true, tipo_empleado: true } },
          usuario_contacto: true,
        },
      }),
      this.prisma.chat_permiso_admin.findMany(),
    ]);

    // Filtramos al propio usuario
    const otros = usuarios.filter((u) => Number(u.id) !== userId);

    // Obtenemos el rol del usuario actual
    const miUsuario = usuarios.find((u) => Number(u.id) === userId);
    const miRol = miUsuario?.usuario_detalle?.rol?.nombre ?? 'Empleado';

    // Set de IDs que tienen permiso para hablar con admin
    const permisoSet = new Set(permisos.map((p) => Number(p.id_empleado)));

    // Función auxiliar para mapear usuario a formato de contacto frontend
    const mapContacto = (u: any, canalSugerido: string) => ({
      id: String(u.id),
      userId: Number(u.id),
      nombre:
        `${u.usuario_detalle?.nombres ?? ''} ${u.usuario_detalle?.apellidos ?? ''}`.trim() ||
        u.usuario,
      avatar: toAbsolute(u.usuario_detalle?.url_foto_perfil),
      tipo:
        u.usuario_detalle?.rol?.nombre === 'Admin'
          ? 'admin'
          : u.usuario_detalle?.rol?.nombre === 'Supervisor'
            ? 'supervisor'
            : 'empleado', // Incluye Empleados y Practicantes
      canal: canalSugerido,
      cargo: u.usuario_detalle?.tipo_empleado?.nombre ?? undefined,
      email:
        u.usuario_contacto?.correo_personal ??
        u.correo_empresarial ??
        undefined,
      puedeHablarConAdmin: permisoSet.has(Number(u.id)),
      online: true, // En producción esto vendría del Gateway
    });

    const contactos: any[] = [];

    // --- LÓGICA DE FILTRADO POR ROL ---

    if (miRol === 'Admin') {
      // 1. ADMIN: Ve a TODOS
      for (const u of otros) {
        contactos.push(mapContacto(u, 'administracion'));
      }
    } else if (miRol === 'Supervisor') {
      // 2. SUPERVISOR: Ve a TODOS
      for (const u of otros) {
        const rolOtro = u.usuario_detalle?.rol?.nombre;
        let canal = 'equipo';
        if (rolOtro === 'Admin') canal = 'administracion';
        else if (rolOtro === 'Supervisor') canal = 'supervision';

        contactos.push(mapContacto(u, canal));
      }
    } else {
      // 3. EMPLEADO / PRACTICANTE: Ve a todos MENOS Admins (salvo permiso)
      for (const u of otros) {
        const rolOtro = u.usuario_detalle?.rol?.nombre;

        // Si el otro es Admin
        if (rolOtro === 'Admin') {
          // Solo agregar si YO (el empleado actual) tengo permiso
          if (permisoSet.has(userId)) {
            contactos.push(mapContacto(u, 'administracion'));
          }
          continue; // Saltar al siguiente
        }

        // Si es Supervisor, Empleado o Practicante -> Agregar siempre
        let canal = 'equipo';
        if (rolOtro === 'Supervisor') canal = 'supervision';

        contactos.push(mapContacto(u, canal));
      }
    }

    return { miId: userId, contactos };
  }

  async getConversaciones(userId: number) {
    const me = BigInt(userId);
    const [partes, usuarios] = await Promise.all([
      this.prisma.chat_participante.findMany({
        where: { id_empleado: me },
        include: {
          chat_conversacion: {
            include: {
              chat_participante: true,
              chat_mensaje: {
                orderBy: { creado_en: 'desc' },
                take: 1,
                include: { chat_adjunto: true, chat_reaccion: true },
              },
            },
          },
        },
      }),
      this.prisma.usuario.findMany({
        include: { usuario_detalle: { include: { rol: true } } },
      }),
    ]);

    const byId = new Map(usuarios.map((u) => [Number(u.id), u]));
    const result: any[] = [];

    for (const p of partes) {
      const conv = p.chat_conversacion;
      const ultimo = conv.chat_mensaje?.[0];

      // Nota: Si quieres ver chats vacíos en la lista, comenta la siguiente línea
      if (!ultimo) continue;

      const otroId =
        conv.tipo === 'directo'
          ? conv.chat_participante.find((x) => x.id_empleado !== me)
            ?.id_empleado
          : undefined;

      const otro = otroId ? byId.get(Number(otroId)) : undefined;
      if (conv.tipo === 'directo' && !otro) continue;

      const visto = await this.prisma.chat_visto.findFirst({
        where: { id_conversacion: conv.id, id_empleado: me },
      });

      const unread = await this.prisma.chat_mensaje.count({
        where: {
          id_conversacion: conv.id,
          id_remitente: { not: me },
          ...(visto ? { creado_en: { gt: visto.visto_en } } : {}),
        },
      });

      result.push({
        id: String(conv.id),
        conversacionId: String(conv.id),
        userId: otroId ? Number(otroId) : undefined,
        nombre:
          conv.tipo === 'directo'
            ? `${otro!.usuario_detalle?.nombres ?? ''} ${otro!.usuario_detalle?.apellidos ?? ''}`.trim() ||
            otro!.usuario
            : (conv.nombre ?? 'Canal'),
        avatar:
          conv.tipo === 'directo'
            ? toAbsolute(otro!.usuario_detalle?.url_foto_perfil)
            : '',
        tipo:
          conv.tipo === 'directo'
            ? otro!.usuario_detalle?.rol?.nombre === 'Admin'
              ? 'admin'
              : otro!.usuario_detalle?.rol?.nombre === 'Supervisor'
                ? 'supervisor'
                : 'empleado'
            : 'grupo',
        equipo:
          conv.tipo !== 'directo' ? (conv.nombre ?? undefined) : undefined,
        canal: conv.tipo === 'directo' ? 'equipo' : 'supervisores',
        unread,
        lastMessage: ultimo.anulado ? '🚫 Mensaje anulado' : ultimo.texto,
        online: true,
      });
    }
    return result;
  }

  async startConversation(userId: number, otroId: number) {
    const conv = await this.ensureDirecta(BigInt(userId), BigInt(otroId));
    return { id: String(conv.id) };
  }

  private mapMensaje(m: any) {
    return {
      id: Number(m.id),
      conversacionId: Number(m.id_conversacion),
      remitenteId: Number(m.id_remitente),
      texto: m.texto,
      editado: m.editado,
      anulado: m.anulado,
      fijado: m.fijado,
      hora: fmtHora(m.creado_en),
      respuestaA: m.id_respuesta_a ? Number(m.id_respuesta_a) : null,
      adjuntos: (m.chat_adjunto ?? []).map((a: any) => ({
        id: String(a.id),
        name: a.nombre,
        type: a.tipo,
        url: toAbsolute(a.url), // ✅ Ahora sí convierte a absoluta
        size: a.size ?? '',
      })),
      reacciones: (m.chat_reaccion ?? []).reduce((acc: any, r: any) => {
        acc[r.emoji] = (acc[r.emoji] || 0) + 1;
        return acc;
      }, {}),
    };
  }

  async getMensajes(conversacionId: number, userId: number) {
    const me = BigInt(userId);
    const msgs = await this.prisma.chat_mensaje.findMany({
      where: { id_conversacion: BigInt(conversacionId) },
      orderBy: { creado_en: 'asc' },
      include: { chat_adjunto: true, chat_reaccion: true, respuesta_a: true },
    });
    await this.prisma.chat_visto.upsert({
      where: {
        id_conversacion_id_empleado: {
          id_conversacion: BigInt(conversacionId),
          id_empleado: me,
        },
      },
      update: { visto_en: new Date() },
      create: { id_conversacion: BigInt(conversacionId), id_empleado: me },
    });
    return msgs.map((m) => this.mapMensaje(m));
  }

  async crearMensaje(
    userId: number,
    conversacionId: number,
    texto: string,
    adjuntos: any[],
    idRespuestaA?: number,
  ) {
    const creado = await this.prisma.chat_mensaje.create({
      data: {
        id_conversacion: BigInt(conversacionId),
        id_remitente: BigInt(userId),
        texto: texto || 'Archivo adjunto',
        id_respuesta_a: idRespuestaA ? BigInt(idRespuestaA) : null,
      },
    });

    if (adjuntos?.length) {
      await this.prisma.chat_adjunto.createMany({
        data: adjuntos.map((a) => ({
          id_mensaje: creado.id,
          nombre: a.name,
          tipo: a.type ?? a.tipo ?? 'archivo',
          url: a.url,
          size: a.size ?? '',
        })),
      });
    }

    const completo = await this.prisma.chat_mensaje.findUnique({
      where: { id: creado.id },
      include: { chat_adjunto: true, chat_reaccion: true },
    });

    const mensaje = this.mapMensaje(completo);
    const participantes = await this.getParticipantesIds(
      BigInt(conversacionId),
    );

    for (const pid of participantes) {
      if (pid !== userId)
        this.gateway.aUsuario(pid, 'chat:mensaje_nuevo', {
          conversacionId: String(conversacionId),
          mensaje,
        });
    }
    return mensaje;
  }

  async editarMensaje(id: number, texto: string, userId: number) {
    const m = await this.prisma.chat_mensaje.findUnique({
      where: { id: BigInt(id) },
    });
    if (!m) throw new NotFoundException('Mensaje no encontrado');
    if (Number(m.id_remitente) !== userId)
      throw new ForbiddenException('No es tu mensaje');

    const actualizado = await this.prisma.chat_mensaje.update({
      where: { id: BigInt(id) },
      data: { texto, editado: true, editado_en: new Date() },
      include: { chat_adjunto: true, chat_reaccion: true },
    });

    const mensaje = this.mapMensaje(actualizado);
    const participantes = await this.getParticipantesIds(m.id_conversacion);
    this.gateway.aVarios(participantes, 'chat:mensaje_editado', mensaje);
    return mensaje;
  }

  async anularMensaje(id: number, userId: number) {
    const m = await this.prisma.chat_mensaje.findUnique({
      where: { id: BigInt(id) },
    });
    if (!m) throw new NotFoundException('Mensaje no encontrado');
    if (Number(m.id_remitente) !== userId)
      throw new ForbiddenException('No es tu mensaje');

    const actualizado = await this.prisma.chat_mensaje.update({
      where: { id: BigInt(id) },
      data: { anulado: true },
      include: { chat_adjunto: true, chat_reaccion: true },
    });

    const mensaje = this.mapMensaje(actualizado);
    const participantes = await this.getParticipantesIds(m.id_conversacion);
    this.gateway.aVarios(participantes, 'chat:mensaje_anulado', mensaje);
    return mensaje;
  }

  async eliminarMensaje(id: number, userId: number) {
    const m = await this.prisma.chat_mensaje.findUnique({
      where: { id: BigInt(id) },
    });
    if (!m) throw new NotFoundException('Mensaje no encontrado');
    if (Number(m.id_remitente) !== userId)
      throw new ForbiddenException('No es tu mensaje');

    await this.prisma.chat_mensaje.delete({ where: { id: BigInt(id) } });
    const participantes = await this.getParticipantesIds(m.id_conversacion);
    this.gateway.aVarios(participantes, 'chat:mensaje_eliminado', {
      id,
      conversacionId: String(m.id_conversacion),
    });
    return { ok: true };
  }

  async toggleFijarMensaje(id: number, userId: number) {
    const m = await this.prisma.chat_mensaje.findUnique({
      where: { id: BigInt(id) },
    });
    if (!m) throw new NotFoundException('Mensaje no encontrado');

    const miRol = await this.getMiRol(userId);
    if (
      miRol !== 'Admin' &&
      miRol !== 'Supervisor' &&
      Number(m.id_remitente) !== userId
    ) {
      throw new ForbiddenException('No tienes permiso para fijar este mensaje');
    }

    const actualizado = await this.prisma.chat_mensaje.update({
      where: { id: BigInt(id) },
      data: { fijado: !m.fijado },
      include: { chat_adjunto: true, chat_reaccion: true },
    });

    const mensaje = this.mapMensaje(actualizado);
    const participantes = await this.getParticipantesIds(m.id_conversacion);
    this.gateway.aVarios(participantes, 'chat:mensaje_fijado', mensaje);
    return mensaje;
  }

  async reaccionarMensaje(idMensaje: number, emoji: string, userId: number) {
    const existente = await this.prisma.chat_reaccion.findFirst({
      where: {
        id_mensaje: BigInt(idMensaje),
        id_empleado: BigInt(userId),
        emoji,
      },
    });

    const msg = await this.prisma.chat_mensaje.findUnique({
      where: { id: BigInt(idMensaje) },
    });
    if (!msg) throw new NotFoundException('Mensaje no encontrado');

    if (existente) {
      await this.prisma.chat_reaccion.delete({ where: { id: existente.id } });
      const participantes = await this.getParticipantesIds(msg.id_conversacion);
      this.gateway.aVarios(participantes, 'chat:reaccion_eliminada', {
        idMensaje,
        emoji,
        userId,
      });
      return { accion: 'eliminada' };
    } else {
      await this.prisma.chat_reaccion.create({
        data: {
          id_mensaje: BigInt(idMensaje),
          id_empleado: BigInt(userId),
          emoji,
        },
      });
      const participantes = await this.getParticipantesIds(msg.id_conversacion);
      this.gateway.aVarios(participantes, 'chat:reaccion_agregada', {
        idMensaje,
        emoji,
        userId,
      });
      return { accion: 'agregada' };
    }
  }

  async crearGrupo(userId: number, nombre: string, miembroIds: number[]) {
    const miRol = await this.getMiRol(userId);
    if (!['Admin', 'Supervisor'].includes(miRol)) {
      throw new ForbiddenException(
        'Solo administradores y supervisores pueden crear grupos',
      );
    }

    const grupo = await this.prisma.chat_conversacion.create({
      data: {
        tipo: 'grupo',
        nombre,
        chat_participante: {
          create: [
            { id_empleado: BigInt(userId), rol: 'admin_grupo' },
            ...miembroIds.map((id) => ({
              id_empleado: BigInt(id),
              rol: 'miembro',
            })),
          ],
        },
      },
      include: { chat_participante: true },
    });

    const todosIds = [userId, ...miembroIds];
    this.gateway.aVarios(todosIds, 'chat:grupo_creado', {
      id: grupo.id.toString(),
      nombre,
    });
    return { id: grupo.id.toString() };
  }

  async togglePermisoAdmin(
    empleadoId: number,
    supervisorId: number,
    activo: boolean,
  ) {
    if (activo) {
      await this.prisma.chat_permiso_admin.upsert({
        where: { id_empleado: BigInt(empleadoId) },
        update: { otorgado_por: BigInt(supervisorId) },
        create: {
          id_empleado: BigInt(empleadoId),
          otorgado_por: BigInt(supervisorId),
        },
      });
    } else {
      await this.prisma.chat_permiso_admin.deleteMany({
        where: { id_empleado: BigInt(empleadoId) },
      });
    }
    this.gateway.aUsuario(empleadoId, 'chat:permiso_admin', {
      empleadoId,
      activo,
    });
    return { ok: true, activo };
  }

  guardarAdjuntos(files: any[]) {
    return (files ?? []).map((f) => ({
      name: f.originalname,
      url: `/uploads/chat/${f.filename}`,
      size:
        f.size < 1024 * 1024
          ? `${Math.max(1, Math.round(f.size / 1024))} KB`
          : `${(f.size / 1024 / 1024).toFixed(1)} MB`,
      type: f.mimetype.startsWith('image/')
        ? 'imagen'
        : f.mimetype.startsWith('audio/')
          ? 'audio'
          : 'archivo',
    }));
  }
} 