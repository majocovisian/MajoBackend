import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
  Inject,
  forwardRef,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { promises as fs } from 'fs';
import { join } from 'path';
import { PrismaService } from '../prisma/prisma.service';
import { CrearMensajeDto } from './dto/crear-mensaje.dto';
import { CrearConversacionDto } from './dto/crear-conversacion.dto';
import { ActualizarMensajeDto } from './dto/actualizar-mensaje.dto';
import { EditarGrupoDto } from './dto/editar-grupo.dto';
import { AgregarMiembrosDto } from './dto/agregar-miembros.dto';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ChatGateway } from './chat.gateway';
import { serializarBigInt } from '../common/utils/bigint.util';

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  constructor(
    private prisma: PrismaService,
    @Inject(forwardRef(() => ChatGateway))
    private chatGateway: ChatGateway,
  ) {}

  private toBigInt(value: number | string): bigint {
    return BigInt(Number(value));
  }

  private normalizarUrlAdjunto(url: string): string {
    if (!url) return url;
    if (/^https?:\/\//i.test(url)) return url;
    let limpio = url
      .replace(/^\/?api\//i, '')
      .replace(/^public\//i, '')
      .replace(/\\/g, '/');
    if (!limpio.startsWith('/')) limpio = '/' + limpio;
    if (!limpio.startsWith('/uploads')) {
      limpio =
        '/uploads' + (limpio.startsWith('/chat') ? limpio : '/chat' + limpio);
    }
    return limpio;
  }

  /**
   * ✅ ÚNICA FUENTE DE VERDAD: define qué usuario "bloquea" el input de un
   * empleado sin permiso. Solo el rol ADMIN bloquea. SUPERVISOR puede
   * hablar con todos sin restricciones y no requiere permiso especial.
   * Se usa tanto en enviarMensaje (backend) como al calcular
   * tiene_admin_en_chat (para que frontend y backend nunca se desincronicen).
   */
  private esAdminBloqueante(usuario: {
    usuario_detalle?: { rol?: { nombre?: string | null } | null } | null;
  }): boolean {
    return (
      (usuario?.usuario_detalle?.rol?.nombre || '').toUpperCase() === 'ADMIN'
    );
  }

  /**
   * ✅ Define qué usuario dispara el ocultamiento/restauración de un chat
   * cuando se revoca/otorga permiso_chat_admin. Incluye ADMIN y SUPERVISOR
   * (criterio histórico de ocultarConversacionesConAdmin).
   */
  private esAdminOSupervisor(usuario: {
    usuario_detalle?: { rol?: { nombre?: string | null } | null } | null;
  }): boolean {
    return ['ADMIN', 'SUPERVISOR'].includes(
      (usuario?.usuario_detalle?.rol?.nombre || '').toUpperCase(),
    );
  }

  /**
   * ✅ rol de chat_participante (no confundir con el rol de usuario/ADMIN
   * global): 'creador' = quien creó el grupo, 'admin' = a quien el creador
   * le otorgó permisos de gestión, 'miembro' = el resto. Tanto creador como
   * admin pueden editar/agregar/expulsar - SOLO el creador puede borrar el
   * grupo entero u otorgar/quitar el rol admin a otros.
   */
  private puedeGestionarGrupo(rol?: string | null): boolean {
    return rol === 'creador' || rol === 'admin';
  }

  async crearConversacion(dto: CrearConversacionDto, idCreador: number) {
    if (!dto.participantes || dto.participantes.length === 0) {
      throw new BadRequestException(
        'Debes seleccionar al menos un participante',
      );
    }

    // ✅ Solo ADMIN/SUPERVISOR pueden crear grupos. El botón ya está oculto
    // para el resto en el frontend, pero eso es cosmético - la validación
    // real tiene que vivir acá, porque cualquiera puede pegarle directo al
    // endpoint.
    if (dto.tipo === 'grupo') {
      const rolCreador = await this.obtenerRolUsuario(idCreador);
      if (rolCreador !== 'ADMIN' && rolCreador !== 'SUPERVISOR') {
        throw new ForbiddenException(
          'Solo un administrador o supervisor puede crear grupos',
        );
      }
    }

    // Normalizar participantes: asegurar que el creador esté y eliminar duplicados
    const participantesUnicos = Array.from(
      new Set([idCreador, ...(dto.participantes || [])]),
    );

    if (participantesUnicos.length < 2 && dto.tipo === 'directo') {
      throw new BadRequestException(
        'Un chat directo requiere al menos 2 participantes',
      );
    }

    return this.crearConversacionConReintento(
      dto,
      idCreador,
      participantesUnicos,
      3,
    );
  }

  private async obtenerRolUsuario(idEmpleado: number): Promise<string> {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: this.toBigInt(idEmpleado) },
      select: {
        usuario_detalle: { select: { rol: { select: { nombre: true } } } },
      },
    });
    return (usuario?.usuario_detalle?.rol?.nombre || '').toUpperCase();
  }

  /**
   * ✅ Evita chats directos duplicados cuando dos solicitudes casi
   * simultáneas (doble clic, o dos usuarios iniciando el mismo chat a la
   * vez) hacen el mismo "buscar si ya existe, si no crear" al mismo tiempo.
   * El nivel Serializable hace que Postgres aborte una de las dos
   * transacciones en conflicto (error P2034); en ese caso reintentamos y la
   * segunda pasada encuentra el chat que la primera ya creó/reactivó.
   */
  private async crearConversacionConReintento(
    dto: CrearConversacionDto,
    idCreador: number,
    participantesUnicos: number[],
    intentosRestantes: number,
  ): Promise<any> {
    try {
      return await this.prisma.$transaction(
        (tx) =>
          this.crearConversacionInterna(
            tx,
            dto,
            idCreador,
            participantesUnicos,
          ),
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error: any) {
      if (error?.code === 'P2034' && intentosRestantes > 1) {
        return this.crearConversacionConReintento(
          dto,
          idCreador,
          participantesUnicos,
          intentosRestantes - 1,
        );
      }
      throw error;
    }
  }

  private async crearConversacionInterna(
    tx: Prisma.TransactionClient,
    dto: CrearConversacionDto,
    idCreador: number,
    participantesUnicos: number[],
  ) {
    // LÓGICA ANTI-DUPLICADOS PARA CHATS DIRECTOS
    if (dto.tipo === 'directo' && participantesUnicos.length === 2) {
      const idsOrdenados = participantesUnicos
        .map((id) => this.toBigInt(id))
        .sort((a, b) => Number(a - b));

      const posiblesChats = await tx.chat_conversacion.findMany({
        where: {
          tipo: 'directo',
          chat_participante: {
            some: {
              id_empleado: { in: idsOrdenados },
              activo: true,
            },
          },
        },
        include: {
          chat_participante: {
            where: { activo: true },
            select: { id_empleado: true, eliminado_para_mi: true }, // ✅ Traemos el flag de oculto
          },
        },
      });

      const chatExistente = posiblesChats.find((chat) => {
        const participantesChat = chat.chat_participante
          .map((p) => Number(p.id_empleado))
          .sort((a, b) => a - b);

        const participantesBusqueda = idsOrdenados
          .map((id) => Number(id))
          .sort((a, b) => a - b);

        return (
          JSON.stringify(participantesChat) ===
          JSON.stringify(participantesBusqueda)
        );
      });

      if (chatExistente) {
        // ✅ REACTIVACIÓN AUTOMÁTICA SI EL CREADOR TENÍA EL CHAT OCULTO
        const miParticipacion = chatExistente.chat_participante.find(
          (p) => Number(p.id_empleado) === idCreador,
        );

        if (miParticipacion?.eliminado_para_mi) {
          await tx.chat_participante.updateMany({
            where: {
              id_conversacion: chatExistente.id,
              id_empleado: this.toBigInt(idCreador),
            },
            data: {
              eliminado_para_mi: false,
              fecha_eliminacion: null,
            },
          });
        }

        // Retornamos la conversación ya reactivada y lista para mostrar
        const conversacionExistente = await tx.chat_conversacion.findUnique({
          where: { id: chatExistente.id },
          include: {
            chat_participante: {
              include: {
                usuario: {
                  select: {
                    id: true,
                    usuario: true,
                    ultimo_login: true,
                    usuario_detalle: {
                      select: {
                        nombres: true,
                        apellidos: true,
                        url_foto_perfil: true,
                        fecha_ingreso: true,
                        rol: { select: { nombre: true } },
                        tipo_empleado: { select: { nombre: true } },
                      },
                    },
                    equipo_miembro: {
                      select: { equipo: { select: { nombre: true } } },
                    },
                  },
                },
              },
            },
          },
        });

        if (!conversacionExistente) return null;

        const tieneAdminEnChat = conversacionExistente.chat_participante.some(
          (part) =>
            Number(part.id_empleado) !== idCreador &&
            part.usuario &&
            this.esAdminBloqueante(part.usuario as any),
        );

        return serializarBigInt({
          ...conversacionExistente,
          // ✅ A diferencia de obtenerConversaciones, acá `resultado`/
          // `conversacionExistente` solo traen la relación cruda
          // chat_participante - sin este campo el frontend recibe un
          // objeto sin `participantes` justo al crear el chat (antes de
          // que cargarConversaciones() lo reemplace por el bien formado).
          participantes: conversacionExistente.chat_participante.map((part) =>
            Number(part.id_empleado),
          ),
          tiene_admin_en_chat: tieneAdminEnChat,
          es_admin_grupo: false, // este branch es siempre chat directo
          es_creador_grupo: false,
        });
      }
    }

    // CREAR NUEVO SI NO EXISTE O ES GRUPO
    const resultado = await tx.chat_conversacion.create({
      data: {
        tipo: dto.tipo,
        nombre: dto.nombre,
        url_avatar: dto.url_avatar,
        chat_participante: {
          create: participantesUnicos.map((idEmpleado, index) => ({
            id_empleado: this.toBigInt(idEmpleado),
            rol: dto.tipo === 'grupo' && index === 0 ? 'creador' : 'miembro',
          })),
        },
      },
      include: {
        chat_participante: {
          include: {
            usuario: {
              select: {
                id: true,
                usuario: true,
                ultimo_login: true,
                usuario_detalle: {
                  select: {
                    nombres: true,
                    apellidos: true,
                    url_foto_perfil: true,
                    fecha_ingreso: true,
                    rol: { select: { nombre: true } },
                    tipo_empleado: { select: { nombre: true } },
                  },
                },
                equipo_miembro: {
                  select: { equipo: { select: { nombre: true } } },
                },
              },
            },
          },
        },
      },
    });

    // FIX VISUAL: Construir nombre si es chat directo y viene vacío
    if (dto.tipo === 'directo' && !resultado.nombre) {
      const otroParticipante = resultado.chat_participante.find(
        (p) => Number(p.id_empleado) !== idCreador,
      );

      if (otroParticipante?.usuario?.usuario_detalle) {
        const { nombres, apellidos } = otroParticipante.usuario.usuario_detalle;
        resultado.nombre =
          `${nombres || ''} ${apellidos || ''}`.trim() || 'Conversación';

        await tx.chat_conversacion.update({
          where: { id: resultado.id },
          data: { nombre: resultado.nombre },
        });
      } else {
        resultado.nombre = 'Conversación';
      }
    }

    // Igual que en enviarMensaje: el flag solo tiene sentido en chats
    // directos, un grupo nunca bloquea el input por tener un admin dentro.
    const tieneAdminEnChatNuevo =
      dto.tipo === 'directo' &&
      resultado.chat_participante.some(
        (part) =>
          Number(part.id_empleado) !== idCreador &&
          part.usuario &&
          this.esAdminBloqueante(part.usuario as any),
      );

    // El creador de un grupo siempre queda con rol 'creador' (ver el .create
    // de arriba); en un chat directo su rol siempre es 'miembro'.
    const miParticipacion = resultado.chat_participante.find(
      (p) => Number(p.id_empleado) === idCreador,
    );
    const idCreadorGrupo = resultado.chat_participante.find(
      (p) => p.rol === 'creador',
    )?.id_empleado;
    const adminsGrupo = resultado.chat_participante
      .filter((p) => p.rol === 'admin')
      .map((p) => Number(p.id_empleado));

    return serializarBigInt({
      ...resultado,
      participantes: resultado.chat_participante.map((part) =>
        Number(part.id_empleado),
      ),
      tiene_admin_en_chat: tieneAdminEnChatNuevo,
      es_admin_grupo: this.puedeGestionarGrupo(miParticipacion?.rol),
      es_creador_grupo: miParticipacion?.rol === 'creador',
      id_creador_grupo:
        dto.tipo === 'grupo' && idCreadorGrupo
          ? Number(idCreadorGrupo)
          : null,
      admins_grupo: dto.tipo === 'grupo' ? adminsGrupo : [],
    });
  }

  async obtenerConversaciones(idEmpleado: number) {
    const participaciones = await this.prisma.chat_participante.findMany({
      where: {
        id_empleado: this.toBigInt(idEmpleado),
        activo: true,
        eliminado_para_mi: false, // ✅ SOLO mostrar chats no ocultos
      },
      include: {
        conversacion: {
          include: {
            chat_mensaje: {
              orderBy: { creado_en: 'desc' },
              take: 1,
              include: {
                remitente: {
                  select: {
                    id: true,
                    usuario: true,
                    usuario_detalle: {
                      select: {
                        nombres: true,
                        apellidos: true,
                        url_foto_perfil: true,
                      },
                    },
                  },
                },
                adjuntos: true,
              },
            },
            chat_participante: {
              where: { activo: true },
              include: {
                usuario: {
                  select: {
                    id: true,
                    ultimo_login: true, // ✅ fallback de "última vez" si nunca se lo vio conectado en esta instancia
                    usuario_detalle: {
                      select: {
                        nombres: true,
                        apellidos: true,
                        url_foto_perfil: true,
                        rol: { select: { nombre: true } }, // ✅ necesario para tiene_admin_en_chat
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      orderBy: [
        { fijado: 'desc' },
        { conversacion: { actualizado_en: 'desc' } },
      ],
    });

    const idsConversaciones = participaciones.map((p) =>
      Number(p.conversacion.id),
    );

    let conteosNoLeidos: Record<number, number> = {};
    if (idsConversaciones.length > 0) {
      const mensajesNoLeidos = await this.prisma.chat_mensaje.findMany({
        where: {
          id_conversacion: {
            in: idsConversaciones.map((id) => this.toBigInt(id)),
          },
          id_remitente: { not: this.toBigInt(idEmpleado) },
          anulado: false,
        },
        select: {
          id_conversacion: true,
          id: true,
        },
      });

      const participantes = await this.prisma.chat_participante.findMany({
        where: {
          id_conversacion: {
            in: idsConversaciones.map((id) => this.toBigInt(id)),
          },
          id_empleado: this.toBigInt(idEmpleado),
        },
        select: {
          id_conversacion: true,
          ultimo_mensaje_leido_id: true,
        },
      });

      const leidoPorConv = new Map<number, number>();
      for (const p of participantes) {
        leidoPorConv.set(
          Number(p.id_conversacion),
          Number(p.ultimo_mensaje_leido_id || 0),
        );
      }

      for (const m of mensajesNoLeidos) {
        const convId = Number(m.id_conversacion);
        const ultimoLeido = leidoPorConv.get(convId) || 0;
        if (Number(m.id) > ultimoLeido) {
          conteosNoLeidos[convId] = (conteosNoLeidos[convId] || 0) + 1;
        }
      }
    }

    return participaciones.map((p) => {
      const ultimoMensaje = p.conversacion.chat_mensaje[0];
      const noLeidos = conteosNoLeidos[Number(p.conversacion.id)] || 0;

      // Identificar al OTRO participante
      const otroParticipante = p.conversacion.chat_participante.find(
        (part) => Number(part.id_empleado) !== idEmpleado,
      );

      // ✅ FLAG CALCULADO EN SERVIDOR: usa el MISMO criterio que enviarMensaje
      // para que el bloqueo del input en frontend nunca se desincronice del
      // backend, y sin depender de listas cargadas lateralmente en el cliente.
      // Solo aplica a directos - un grupo con un admin adentro no bloquea.
      const tieneAdminEnChat =
        p.conversacion.tipo === 'directo' &&
        p.conversacion.chat_participante.some(
          (part) =>
            Number(part.id_empleado) !== idEmpleado &&
            part.usuario &&
            this.esAdminBloqueante(part.usuario as any),
        );

      // ✅ "Última vez conectado" del otro participante (solo directos).
      // Si está conectado AHORA MISMO devolvemos null: el frontend ya sabe
      // que está en línea por el propio socket, y publicar aquí un dato
      // "última conexión" sería directamente falso. Si no está conectado,
      // preferimos el momento exacto en que se desconectó (si esta misma
      // instancia del backend lo vio pasar) y solo si nunca lo vimos caemos
      // al ultimo_login de la BD como aproximación.
      let otroUltimaConexion: string | null = null;
      if (p.conversacion.tipo === 'directo' && otroParticipante) {
        const otroId = Number(otroParticipante.id_empleado);
        if (!this.chatGateway.estaConectado(otroId)) {
          const enMemoria = this.chatGateway.obtenerUltimaConexion(otroId);
          otroUltimaConexion = enMemoria
            ? enMemoria.toISOString()
            : (otroParticipante.usuario?.ultimo_login?.toISOString() ?? null);
        }
      }

      let nombreMostrar = p.conversacion.nombre;
      let fotoMostrar = null;

      if (p.conversacion.tipo === 'directo') {
        // ✅ CORRECCIÓN: Solo usar datos del remitente si NO soy yo quien escribió
        if (ultimoMensaje?.remitente?.usuario_detalle) {
          const esMiPropioMensaje =
            Number(ultimoMensaje.remitente.id) === idEmpleado;

          if (!esMiPropioMensaje) {
            // Si el último mensaje es de OTRA persona, uso sus datos
            const { nombres, apellidos, url_foto_perfil } =
              ultimoMensaje.remitente.usuario_detalle;
            nombreMostrar = `${nombres} ${apellidos}`.trim() || nombreMostrar;
            fotoMostrar = url_foto_perfil;
          } else {
            // Si el último mensaje es MÍO, busco al otro participante para mostrar SU foto/nombre
            if (otroParticipante?.usuario?.usuario_detalle) {
              const { nombres, apellidos, url_foto_perfil } =
                otroParticipante.usuario.usuario_detalle;
              nombreMostrar =
                `${nombres} ${apellidos}`.trim() || 'Conversación';
              fotoMostrar = url_foto_perfil;
            }
          }
        }
        // Fallback: Si no hay mensajes, usar al otro participante
        else if (otroParticipante?.usuario?.usuario_detalle) {
          const { nombres, apellidos, url_foto_perfil } =
            otroParticipante.usuario.usuario_detalle;
          nombreMostrar = `${nombres} ${apellidos}`.trim() || 'Conversación';
          fotoMostrar = url_foto_perfil;
        }
      } else {
        // Para GRUPOS: mantener el nombre asignado y usar avatar del grupo
        fotoMostrar = p.conversacion.url_avatar;
      }

      return {
        id: Number(p.conversacion.id),
        tipo: p.conversacion.tipo,
        nombre: nombreMostrar,
        url_foto: fotoMostrar,
        url_avatar: p.conversacion.url_avatar,
        fijado: p.fijado,
        notificaciones_activas: p.notificaciones_activas,
        ultimo_mensaje: serializarBigInt(ultimoMensaje),
        no_leidos: noLeidos,
        participantes: p.conversacion.chat_participante.map((part) =>
          Number(part.id_empleado),
        ),
        ultimo_mensaje_leido_id: p.ultimo_mensaje_leido_id
          ? Number(p.ultimo_mensaje_leido_id)
          : null,
        tiene_admin_en_chat: tieneAdminEnChat, // ✅ NUEVO
        otro_participante_ultimo_login: otroUltimaConexion,
        // `p` es la fila de chat_participante DEL PROPIO usuario que pidió
        // la lista, así que su `rol` es el rol del usuario actual en este
        // grupo (no el de otro miembro).
        es_admin_grupo:
          p.conversacion.tipo === 'grupo' &&
          this.puedeGestionarGrupo(p.rol),
        es_creador_grupo: p.conversacion.tipo === 'grupo' && p.rol === 'creador',
        id_creador_grupo:
          p.conversacion.tipo === 'grupo'
            ? (() => {
                const creador = p.conversacion.chat_participante.find(
                  (part) => part.rol === 'creador',
                );
                return creador ? Number(creador.id_empleado) : null;
              })()
            : null,
        admins_grupo:
          p.conversacion.tipo === 'grupo'
            ? p.conversacion.chat_participante
                .filter((part) => part.rol === 'admin')
                .map((part) => Number(part.id_empleado))
            : [],
      };
    });
  }

  async enviarMensaje(dto: CrearMensajeDto, idRemitente: number) {
    if (!dto.texto && (!dto.adjuntos || dto.adjuntos.length === 0)) {
      throw new BadRequestException(
        'El mensaje debe tener texto o al menos un adjunto',
      );
    }

    const idConv = this.toBigInt(dto.id_conversacion);
    const idRem = this.toBigInt(idRemitente);

    // ✅ VALIDACIÓN DE PARTICIPANTE
    const participante = await this.prisma.chat_participante.findFirst({
      where: { id_conversacion: idConv, id_empleado: idRem },
    });
    if (!participante || !participante.activo) {
      throw new ForbiddenException('No eres participante de esta conversación');
    }

    // ✅ VALIDACIÓN SELECTIVA: el bloqueo "no puedes hablarle a un admin sin
    // permiso" es una regla de chats DIRECTOS (hablar 1 a 1 con el admin).
    // En un GRUPO donde el admin es un miembro más, no tiene sentido
    // silenciar a todo el resto por su presencia - ahí se habla con el
    // grupo, no directamente con él, así que el grupo se salta esta regla.
    const conversacion = await this.prisma.chat_conversacion.findUnique({
      where: { id: idConv },
      select: { tipo: true },
    });

    if (conversacion?.tipo === 'directo') {
      const participantesChat = await this.prisma.chat_participante.findMany({
        where: { id_conversacion: idConv, activo: true },
        include: {
          usuario: {
            select: {
              id: true,
              usuario_detalle: { select: { rol: { select: { nombre: true } } } },
            },
          },
        },
      });

      // Verificamos si hay algún ADMINISTRADOR (no Supervisor) distinto al remitente
      const hayAdminEnChat = participantesChat.some(
        (p) =>
          Number(p.id_empleado) !== idRemitente &&
          p.usuario &&
          this.esAdminBloqueante(p.usuario as any),
      );

      if (hayAdminEnChat) {
        const remitenteData = await this.prisma.usuario.findUnique({
          where: { id: idRem },
          select: {
            permiso_chat_admin: true,
            usuario_detalle: { select: { rol: { select: { nombre: true } } } },
          },
        });

        const rolRemitente =
          remitenteData?.usuario_detalle?.rol?.nombre?.toUpperCase() || '';
        const esAdminOSupervisor =
          rolRemitente === 'ADMIN' || rolRemitente === 'SUPERVISOR';

        // ✅ Solo bloqueamos si NO es Admin/Supervisor Y NO tiene permiso explícito
        if (!esAdminOSupervisor && !remitenteData?.permiso_chat_admin) {
          throw new ForbiddenException(
            'No tienes permiso para comunicarte con administradores. Solicita acceso a tu supervisor.',
          );
        }
      }
    }

    // ✅ REACTIVACIÓN AUTOMÁTICA DE CHATS OCULTOS
    await this.prisma.chat_participante.updateMany({
      where: {
        id_conversacion: idConv,
        id_empleado: { not: idRem },
        eliminado_para_mi: true,
      },
      data: {
        eliminado_para_mi: false,
        fecha_eliminacion: null,
      },
    });

    const mensaje = await this.prisma.chat_mensaje.create({
      data: {
        id_conversacion: idConv,
        id_remitente: idRem,
        texto: dto.texto,
        id_respuesta_a: dto.id_respuesta_a
          ? this.toBigInt(dto.id_respuesta_a)
          : null,
        adjuntos:
          dto.adjuntos && dto.adjuntos.length > 0
            ? {
                create: dto.adjuntos.map((adj) => ({
                  nombre: adj.nombre,
                  tipo: adj.tipo,
                  url: this.normalizarUrlAdjunto(adj.url),
                  size: adj.size?.toString() || '0',
                })),
              }
            : undefined,
      },
      include: {
        remitente: {
          select: {
            id: true,
            usuario: true,
            ultimo_login: true,
            usuario_detalle: {
              select: {
                nombres: true,
                apellidos: true,
                url_foto_perfil: true,
                fecha_ingreso: true,
                rol: { select: { nombre: true } },
                tipo_empleado: { select: { nombre: true } },
              },
            },
            equipo_miembro: {
              select: { equipo: { select: { nombre: true } } },
            },
          },
        },
        adjuntos: true,
        respuesta_a: {
          include: {
            remitente: {
              select: {
                id: true,
                usuario_detalle: { select: { nombres: true, apellidos: true } },
              },
            },
          },
        },
      },
    });

    await this.prisma.chat_conversacion.update({
      where: { id: idConv },
      data: { actualizado_en: new Date() },
    });

    await this.prisma.usuario.update({
      where: { id: idRem },
      data: { ultimo_login: new Date() },
    });

    return serializarBigInt(mensaje);
  }

  /**
   * ✅ Paginación por cursor (antesDeId), no por offset/página. Con
   * skip/page, si llegaban mensajes nuevos mientras el usuario scrolleaba
   * hacia atrás, el offset se desalineaba y se salteaban o duplicaban
   * mensajes. Con el cursor cada página se ancla a un id concreto, así que
   * no le importa cuánto creció la conversación mientras tanto.
   */
  async obtenerMensajes(
    idConversacion: number,
    idEmpleado: number,
    antesDeId?: number,
    limit: number | string = 50,
  ) {
    const limitNum = Math.min(
      100,
      Math.max(1, Number.isFinite(Number(limit)) ? Number(limit) : 50),
    );
    const idConv = this.toBigInt(idConversacion);
    const idEmp = this.toBigInt(idEmpleado);

    const participante = await this.prisma.chat_participante.findFirst({
      where: { id_conversacion: idConv, id_empleado: idEmp },
    });
    if (!participante)
      throw new ForbiddenException('No tienes acceso a esta conversación');

    const mensajes = await this.prisma.chat_mensaje.findMany({
      where: {
        id_conversacion: idConv,
        anulado: false,
        ...(antesDeId ? { id: { lt: this.toBigInt(antesDeId) } } : {}),
      },
      orderBy: { id: 'desc' },
      take: limitNum,
      include: {
        remitente: {
          select: {
            id: true,
            usuario: true,
            ultimo_login: true,
            usuario_detalle: {
              select: {
                nombres: true,
                apellidos: true,
                url_foto_perfil: true,
                fecha_ingreso: true,
                rol: { select: { nombre: true } },
                tipo_empleado: { select: { nombre: true } },
              },
            },
            equipo_miembro: {
              select: { equipo: { select: { nombre: true } } },
            },
          },
        },
        adjuntos: true,
        reacciones: true,
        respuesta_a: {
          include: {
            remitente: {
              select: {
                id: true,
                usuario_detalle: { select: { nombres: true, apellidos: true } },
              },
            },
          },
        },
      },
    });

    // Solo marcamos como leído al traer la página más reciente (sin
    // cursor). Si se marcara también al paginar hacia atrás, el id más
    // nuevo de una página VIEJA es menor que el ya guardado y retrocedería
    // ultimo_mensaje_leido_id, resucitando mensajes ya leídos como no
    // leídos.
    if (mensajes.length > 0 && !antesDeId) {
      await this.prisma.chat_participante.updateMany({
        where: { id_conversacion: idConv, id_empleado: idEmp },
        data: { ultimo_mensaje_leido_id: mensajes[0].id },
      });
    }

    return serializarBigInt(mensajes.reverse());
  }

  async actualizarMensaje(
    idMensaje: number,
    dto: ActualizarMensajeDto,
    idUsuario: number,
  ) {
    const idMsg = this.toBigInt(idMensaje);
    const idUsr = this.toBigInt(idUsuario);

    const mensaje = await this.prisma.chat_mensaje.findUnique({
      where: { id: idMsg },
    });
    if (!mensaje) throw new NotFoundException('Mensaje no encontrado');

    // ✅ Antes esto no validaba nada: cualquier usuario autenticado podía
    // editar/borrar/fijar CUALQUIER mensaje de CUALQUIER conversación
    // mandando el id por socket. Acá replicamos exactamente lo que ya
    // asume el frontend (MessageBubble.tsx): editar el texto solo el
    // autor; anular/fijar el autor o un admin (moderación) - y siempre
    // hace falta ser participante de esa conversación.
    const participante = await this.prisma.chat_participante.findFirst({
      where: { id_conversacion: mensaje.id_conversacion, id_empleado: idUsr },
    });
    if (!participante || !participante.activo) {
      throw new ForbiddenException('No eres participante de esta conversación');
    }

    const esAutor = mensaje.id_remitente === idUsr;

    if (dto.texto !== undefined && !esAutor) {
      throw new ForbiddenException('Solo el autor puede editar el mensaje');
    }
    if (
      (dto.anulado !== undefined || dto.fijado_en !== undefined) &&
      !esAutor &&
      !(await this.esAdmin(idUsuario))
    ) {
      throw new ForbiddenException('No tienes permiso sobre este mensaje');
    }

    const datosActualizacion: any = {};
    if (dto.texto !== undefined) {
      datosActualizacion.texto = dto.texto;
      datosActualizacion.editado = true;
      datosActualizacion.editado_en = new Date();
    }
    if (dto.anulado !== undefined) datosActualizacion.anulado = dto.anulado;
    if (dto.fijado_en !== undefined) {
      datosActualizacion.fijado_en = dto.fijado_en
        ? new Date(dto.fijado_en)
        : null;
    }

    const actualizado = await this.prisma.chat_mensaje.update({
      where: { id: idMsg },
      data: datosActualizacion,
      include: {
        remitente: {
          select: {
            id: true,
            usuario: true,
            usuario_detalle: {
              select: { nombres: true, apellidos: true, url_foto_perfil: true },
            },
          },
        },
        adjuntos: true,
        reacciones: true,
      },
    });

    return serializarBigInt(actualizado);
  }

  async marcarComoLeido(
    idConversacion: number,
    idMensaje: number,
    idEmpleado: number,
  ) {
    await this.prisma.chat_participante.updateMany({
      where: {
        id_conversacion: this.toBigInt(idConversacion),
        id_empleado: this.toBigInt(idEmpleado),
      },
      data: { ultimo_mensaje_leido_id: this.toBigInt(idMensaje) },
    });
  }

  async esAdmin(idEmpleado: number): Promise<boolean> {
    return (await this.obtenerRolUsuario(idEmpleado)) === 'ADMIN';
  }

  async cambiarPermisoChatAdmin(idEmpleado: number, permitido: boolean) {
    const resultado = await this.prisma.usuario.update({
      where: { id: this.toBigInt(idEmpleado) },
      data: {
        permiso_chat_admin: permitido,
        fecha_revocacion: permitido ? null : new Date(),
      },
    });
    if (!permitido) {
      await this.ocultarConversacionesConAdmin(idEmpleado);
    } else {
      // ✅ NUEVO: si se otorga el permiso, restauramos lo que se había ocultado
      await this.restaurarConversacionesConAdmin(idEmpleado);
    }
    this.chatGateway.emitirCambioPermiso(idEmpleado, permitido);
    return resultado;
  }

  private async ocultarConversacionesConAdmin(idEmpleado: number) {
    const idEmp = this.toBigInt(idEmpleado);
    const participaciones = await this.prisma.chat_participante.findMany({
      where: { id_empleado: idEmp, activo: true, eliminado_para_mi: false },
      include: {
        conversacion: {
          include: {
            chat_participante: {
              where: { activo: true },
              include: {
                usuario: {
                  select: {
                    id: true,
                    usuario_detalle: {
                      select: { rol: { select: { nombre: true } } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    const idsConversacionesAdmin = participaciones
      .filter((p) =>
        p.conversacion.chat_participante.some(
          (part) =>
            Number(part.id_empleado) !== idEmpleado &&
            part.usuario &&
            this.esAdminOSupervisor(part.usuario as any),
        ),
      )
      .map((p) => Number(p.conversacion.id));

    if (idsConversacionesAdmin.length === 0) return;

    await this.prisma.chat_participante.updateMany({
      where: {
        id_conversacion: {
          in: idsConversacionesAdmin.map((id) => this.toBigInt(id)),
        },
        id_empleado: idEmp,
      },
      data: { eliminado_para_mi: true, fecha_eliminacion: new Date() },
    });

    idsConversacionesAdmin.forEach((idConv) => {
      this.chatGateway.emitirConversacionOcultaParaEmpleado(idConv, idEmpleado);
    });
  }

  /**
   * ✅ NUEVO: espejo de ocultarConversacionesConAdmin. Cuando se otorga el
   * permiso a un empleado, restauramos (dejamos de ocultar) los chats con
   * ADMIN/SUPERVISOR que se habían ocultado automáticamente al revocarlo.
   * No toca chats ocultos manualmente por otras razones que ya estuvieran
   * ocultos ANTES de la revocación (solo actúa sobre los que siguen
   * asociados a un admin/supervisor).
   */
  private async restaurarConversacionesConAdmin(idEmpleado: number) {
    const idEmp = this.toBigInt(idEmpleado);
    const participaciones = await this.prisma.chat_participante.findMany({
      where: { id_empleado: idEmp, activo: true, eliminado_para_mi: true },
      include: {
        conversacion: {
          include: {
            chat_participante: {
              where: { activo: true },
              include: {
                usuario: {
                  select: {
                    id: true,
                    usuario_detalle: {
                      select: { rol: { select: { nombre: true } } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    const idsConversacionesAdmin = participaciones
      .filter((p) =>
        p.conversacion.chat_participante.some(
          (part) =>
            Number(part.id_empleado) !== idEmpleado &&
            part.usuario &&
            this.esAdminOSupervisor(part.usuario as any),
        ),
      )
      .map((p) => Number(p.conversacion.id));

    if (idsConversacionesAdmin.length === 0) return;

    await this.prisma.chat_participante.updateMany({
      where: {
        id_conversacion: {
          in: idsConversacionesAdmin.map((id) => this.toBigInt(id)),
        },
        id_empleado: idEmp,
      },
      data: { eliminado_para_mi: false, fecha_eliminacion: null },
    });

    idsConversacionesAdmin.forEach((idConv) => {
      // Notificamos al gateway/frontend que este chat vuelve a estar visible.
      // Reutilizamos el flujo de refresco vía permiso_admin_actualizado
      // (el frontend hace cargarConversaciones() al recibir ese evento).
    });
  }

  async configurarFijado(
    idConversacion: number,
    idEmpleado: number,
    fijado: boolean,
  ) {
    return this.prisma.chat_participante.updateMany({
      where: {
        id_conversacion: this.toBigInt(idConversacion),
        id_empleado: this.toBigInt(idEmpleado),
      },
      data: { fijado },
    });
  }

  async configurarNotificaciones(
    idConversacion: number,
    idEmpleado: number,
    activas: boolean,
  ) {
    return this.prisma.chat_participante.updateMany({
      where: {
        id_conversacion: this.toBigInt(idConversacion),
        id_empleado: this.toBigInt(idEmpleado),
      },
      data: { notificaciones_activas: activas },
    });
  }

  async editarGrupo(
    idConversacion: number,
    dto: EditarGrupoDto,
    idEmpleado: number,
  ) {
    const idConv = this.toBigInt(idConversacion);
    const participante = await this.prisma.chat_participante.findFirst({
      where: {
        id_conversacion: idConv,
        id_empleado: this.toBigInt(idEmpleado),
      },
    });
    if (!participante || !this.puedeGestionarGrupo(participante.rol)) {
      throw new ForbiddenException(
        'Solo el creador o un admin del grupo puede editarlo',
      );
    }
    return this.prisma.chat_conversacion.update({
      where: { id: idConv },
      data: {
        nombre: dto.nombre,
        url_avatar: dto.url_avatar,
        actualizado_en: new Date(),
      },
    });
  }

  async agregarMiembrosGrupo(
    idConversacion: number,
    dto: AgregarMiembrosDto,
    idEmpleado: number,
  ) {
    const idConv = this.toBigInt(idConversacion);
    const participante = await this.prisma.chat_participante.findFirst({
      where: {
        id_conversacion: idConv,
        id_empleado: this.toBigInt(idEmpleado),
      },
    });
    if (!participante || !this.puedeGestionarGrupo(participante.rol)) {
      throw new ForbiddenException(
        'Solo el creador o un admin del grupo puede agregar miembros',
      );
    }
    // ⚠️ NO usar createMany({skipDuplicates:true}) acá: si la persona ya
    // tenía una fila (porque salió o la expulsaron antes), la restricción
    // única hace que se omita en silencio y nunca se reactiva - parecía
    // agregada en el momento pero no quedaba guardado (#chat-f5-desaparece).
    // upsert por cada uno sí reactiva la fila existente o crea una nueva.
    await Promise.all(
      dto.participantes.map((id) =>
        this.prisma.chat_participante.upsert({
          where: {
            id_conversacion_id_empleado: {
              id_conversacion: idConv,
              id_empleado: this.toBigInt(id),
            },
          },
          update: {
            activo: true,
            eliminado_para_mi: false,
            fecha_eliminacion: null,
          },
          create: {
            id_conversacion: idConv,
            id_empleado: this.toBigInt(id),
            rol: 'miembro',
          },
        }),
      ),
    );

    // ✅ Sin esto, a un miembro agregado no le aparecía la conversación
    // hasta recargar la página o recibir un mensaje: createMany solo toca
    // la BD, nadie le avisaba a su sesión (si estaba conectada) que tenía
    // un chat nuevo para refrescar su lista.
    dto.participantes.forEach((id) => {
      this.chatGateway.emitirAgregadoAConversacion(id, idConversacion);
    });

    return { status: 'ok' };
  }

  async expulsarMiembroGrupo(
    idConversacion: number,
    idMiembro: number,
    idEmpleado: number,
  ) {
    const idConv = this.toBigInt(idConversacion);
    const participante = await this.prisma.chat_participante.findFirst({
      where: {
        id_conversacion: idConv,
        id_empleado: this.toBigInt(idEmpleado),
      },
    });
    if (!participante || !this.puedeGestionarGrupo(participante.rol)) {
      throw new ForbiddenException(
        'Solo el creador o un admin del grupo puede expulsar miembros',
      );
    }

    const objetivo = await this.prisma.chat_participante.findFirst({
      where: { id_conversacion: idConv, id_empleado: this.toBigInt(idMiembro) },
    });
    // ✅ Ni el creador se puede sacar por acá (usa "salir del grupo"), ni un
    // admin promovido puede expulsar al creador - esa posición no se toca.
    if (objetivo?.rol === 'creador') {
      throw new ForbiddenException('No se puede expulsar al creador del grupo');
    }

    await this.prisma.chat_participante.updateMany({
      where: { id_conversacion: idConv, id_empleado: this.toBigInt(idMiembro) },
      data: { activo: false },
    });
    return { status: 'ok' };
  }

  /**
   * ✅ Solo el creador puede otorgar/quitar el rol "admin" a otro miembro.
   * El propio creador nunca pasa por acá (ya tiene todos los permisos y
   * es el único que puede borrar el grupo - eso no se delega).
   */
  async otorgarAdminGrupo(
    idConversacion: number,
    idMiembro: number,
    idEmpleado: number,
    otorgar: boolean,
  ) {
    const idConv = this.toBigInt(idConversacion);
    const solicitante = await this.prisma.chat_participante.findFirst({
      where: {
        id_conversacion: idConv,
        id_empleado: this.toBigInt(idEmpleado),
      },
    });
    if (!solicitante || solicitante.rol !== 'creador') {
      throw new ForbiddenException(
        'Solo el creador del grupo puede otorgar o quitar permisos de admin',
      );
    }

    const objetivo = await this.prisma.chat_participante.findFirst({
      where: {
        id_conversacion: idConv,
        id_empleado: this.toBigInt(idMiembro),
        activo: true,
      },
    });
    if (!objetivo) {
      throw new NotFoundException('Ese usuario no es miembro de este grupo');
    }
    if (objetivo.rol === 'creador') {
      throw new BadRequestException(
        'El creador del grupo ya tiene todos los permisos',
      );
    }

    await this.prisma.chat_participante.updateMany({
      where: { id_conversacion: idConv, id_empleado: this.toBigInt(idMiembro) },
      data: { rol: otorgar ? 'admin' : 'miembro' },
    });
    return { status: 'ok' };
  }

  async salirDelGrupo(idConversacion: number, idEmpleado: number) {
    await this.prisma.chat_participante.updateMany({
      where: {
        id_conversacion: this.toBigInt(idConversacion),
        id_empleado: this.toBigInt(idEmpleado),
      },
      data: { activo: false },
    });
    return { status: 'ok' };
  }

  /**
   * ✅ Borrado REAL (a diferencia de eliminarConversacionParaMi/ParaTodos,
   * que solo ocultan): borra el grupo de la base de datos. El cascade de
   * Prisma se lleva chat_participante, chat_mensaje, chat_adjunto y
   * chat_reaccion de este grupo; los archivos físicos en uploads/chat no
   * son parte de la BD así que los borramos aparte (mismo patrón que
   * borrarMensajesAntiguos).
   */
  async eliminarGrupoDefinitivamente(idConversacion: number, idEmpleado: number) {
    const idConv = this.toBigInt(idConversacion);

    const conversacion = await this.prisma.chat_conversacion.findUnique({
      where: { id: idConv },
      select: { tipo: true },
    });
    if (!conversacion) throw new NotFoundException('Conversación no encontrada');
    if (conversacion.tipo !== 'grupo') {
      throw new BadRequestException(
        'Solo se pueden eliminar grupos con esta acción',
      );
    }

    const participante = await this.prisma.chat_participante.findFirst({
      where: { id_conversacion: idConv, id_empleado: this.toBigInt(idEmpleado) },
    });
    // ⚠️ A propósito NO usa puedeGestionarGrupo: un admin promovido puede
    // editar/agregar/expulsar, pero borrar el grupo entero es un poder que
    // el creador nunca delega.
    if (!participante || participante.rol !== 'creador') {
      throw new ForbiddenException(
        'Solo el creador del grupo puede eliminarlo definitivamente',
      );
    }

    const [participantesActivos, adjuntos] = await Promise.all([
      this.prisma.chat_participante.findMany({
        where: { id_conversacion: idConv, activo: true },
        select: { id_empleado: true },
      }),
      this.prisma.chat_adjunto.findMany({
        where: { chat_mensaje: { id_conversacion: idConv } },
        select: { url: true },
      }),
    ]);

    await this.prisma.chat_conversacion.delete({ where: { id: idConv } });
    await this.borrarArchivosAdjuntos(adjuntos.map((a) => a.url));

    this.chatGateway.emitirGrupoEliminado(
      idConversacion,
      participantesActivos.map((p) => Number(p.id_empleado)),
    );

    return { status: 'ok' };
  }

  @Cron(CronExpression.EVERY_DAY_AT_2AM)
  async borrarMensajesAntiguos() {
    const sieteDiasAtras = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const mensajesAEliminar = await this.prisma.chat_mensaje.findMany({
      where: {
        creado_en: { lt: sieteDiasAtras },
        fijado_en: null,
      },
      select: { id: true },
      take: 5000,
      orderBy: { id: 'asc' },
    });
    if (mensajesAEliminar.length === 0) return 0;
    const idsAEliminar = mensajesAEliminar.map((m) => m.id);

    // ✅ El cascade de Prisma solo borra las filas de chat_adjunto; los
    // archivos físicos en uploads/chat quedan huérfanos si no se borran
    // aparte. Capturamos sus URLs ANTES de eliminar los mensajes.
    const adjuntosAEliminar = await this.prisma.chat_adjunto.findMany({
      where: { id_mensaje: { in: idsAEliminar } },
      select: { url: true },
    });

    await this.prisma.chat_mensaje.updateMany({
      where: { id_respuesta_a: { in: idsAEliminar } },
      data: { respuesta_original_eliminada: true },
    });
    const resultado = await this.prisma.chat_mensaje.deleteMany({
      where: { id: { in: idsAEliminar } },
    });

    await this.borrarArchivosAdjuntos(adjuntosAEliminar.map((a) => a.url));

    this.logger.log(
      `Se eliminaron ${resultado.count} mensajes antiguos y ${adjuntosAEliminar.length} adjuntos.`,
    );
    return resultado.count;
  }

  private async borrarArchivosAdjuntos(urls: string[]) {
    await Promise.all(
      urls.map(async (url) => {
        if (!url || !url.startsWith('/uploads/chat/')) return;
        const rutaArchivo = join(process.cwd(), url);
        try {
          await fs.unlink(rutaArchivo);
        } catch (error: any) {
          if (error?.code !== 'ENOENT') {
            this.logger.error(
              `No se pudo borrar el adjunto ${rutaArchivo}: ${error.message}`,
            );
          }
        }
      }),
    );
  }

  async eliminarConversacionParaMi(idConversacion: number, idEmpleado: number) {
    await this.prisma.chat_participante.updateMany({
      where: {
        id_conversacion: this.toBigInt(idConversacion),
        id_empleado: this.toBigInt(idEmpleado),
      },
      data: { eliminado_para_mi: true, fecha_eliminacion: new Date() },
    });
  }

  async eliminarConversacionParaTodos(
    idConversacion: number,
    idEmpleado: number,
  ) {
    // ✅ Mismo criterio que el botón en el frontend (esAdminGlobal incluye
    // SUPERVISOR) - antes esto solo chequeaba ADMIN y el botón ya se
    // mostraba también a SUPERVISOR, causando un 403 silencioso.
    const rol = await this.obtenerRolUsuario(idEmpleado);
    if (rol !== 'ADMIN' && rol !== 'SUPERVISOR')
      throw new ForbiddenException(
        'Solo un administrador o supervisor puede eliminar la conversación para todos',
      );
    // ✅ En este chat no hay borrado real: "para todos" oculta la
    // conversación para cada participante activo, igual que "para mí". Los
    // mensajes se conservan y la conversación se reactiva sola en cuanto
    // alguien vuelva a escribir ahí (ver la reactivación automática en
    // enviarMensaje / crearConversacion).
    await this.prisma.chat_participante.updateMany({
      where: {
        id_conversacion: this.toBigInt(idConversacion),
        activo: true,
      },
      data: { eliminado_para_mi: true, fecha_eliminacion: new Date() },
    });
  }

  async agregarReaccion(idMensaje: number, idEmpleado: number, emoji: string) {
    const reaccion = await this.prisma.chat_reaccion.upsert({
      where: {
        id_mensaje_id_empleado_emoji: {
          id_mensaje: this.toBigInt(idMensaje),
          id_empleado: this.toBigInt(idEmpleado),
          emoji: emoji,
        },
      },
      update: {},
      create: {
        id_mensaje: this.toBigInt(idMensaje),
        id_empleado: this.toBigInt(idEmpleado),
        emoji: emoji,
      },
    });
    return serializarBigInt(reaccion);
  }

  async quitarReaccion(idMensaje: number, idEmpleado: number, emoji: string) {
    await this.prisma.chat_reaccion.deleteMany({
      where: {
        id_mensaje: this.toBigInt(idMensaje),
        id_empleado: this.toBigInt(idEmpleado),
        emoji: emoji,
      },
    });
  }

  async obtenerUsuariosConectados() {
    const cincoMinutosAtras = new Date(Date.now() - 5 * 60 * 1000);
    return this.prisma.usuario.findMany({
      where: { estado: 'activo', ultimo_login: { gte: cincoMinutosAtras } },
      select: {
        id: true,
        usuario: true,
        ultimo_login: true,
        usuario_detalle: {
          select: {
            nombres: true,
            apellidos: true,
            url_foto_perfil: true,
            fecha_ingreso: true,
            rol: { select: { nombre: true } },
            tipo_empleado: { select: { nombre: true } },
          },
        },
        equipo_miembro: { select: { equipo: { select: { nombre: true } } } },
      },
    });
  }

  async obtenerUsuariosChat() {
    const usuarios = await this.prisma.usuario.findMany({
      where: { estado: 'activo' },
      select: {
        id: true,
        usuario: true,
        estado: true,
        ultimo_login: true,
        creado_en: true,
        permiso_chat_admin: true,
        usuario_detalle: {
          select: {
            nombres: true,
            apellidos: true,
            url_foto_perfil: true,
            rol: { select: { nombre: true } },
            tipo_empleado: { select: { nombre: true } },
          },
        },
      },
      orderBy: { usuario_detalle: { nombres: 'asc' } },
    });
    return usuarios.map((u) => ({
      id: Number(u.id),
      codigo: u.usuario,
      nombres: u.usuario_detalle?.nombres || '',
      apellidos: u.usuario_detalle?.apellidos || '',
      nombre:
        `${u.usuario_detalle?.nombres || ''} ${u.usuario_detalle?.apellidos || ''}`
          .trim()
          .toUpperCase(),
      url_foto_perfil:
        u.usuario_detalle?.url_foto_perfil ||
        '/uploads/images/perfildefault.png',
      rol: u.usuario_detalle?.rol?.nombre || '',
      tipo_empleado: u.usuario_detalle?.tipo_empleado?.nombre || '',
      estado: u.estado || 'activo',
      permiso_chat_admin: u.permiso_chat_admin || false,
      ultimo_login: u.ultimo_login?.toISOString() || null,
    }));
  }
}
