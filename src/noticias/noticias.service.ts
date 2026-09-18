import {
    Injectable,
    NotFoundException,
    ForbiddenException,
    BadRequestException,
    Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CrearNoticiaDto } from './dto/crear-noticia.dto';
import { ActualizarNoticiaDto } from './dto/actualizar-noticia.dto';
import { CrearChisteDto } from './dto/crear-chiste.dto';
import { NotificacionesGateway } from './noticias.gateway';

// Lista de palabras prohibidas (puedes expandirla según necesites)
const BANNED_WORDS = [
    'groseria', 'insulto', 'ofensa', 'estupido', 'idiota',
    'tonto', 'burro', 'feo', 'odio', 'maldito',
];

export type EstadoChiste = 'aprobado' | 'pendiente' | 'rechazado';

@Injectable()
export class NoticiasService {
    private readonly logger = new Logger(NoticiasService.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly notificacionesGateway: NotificacionesGateway,
    ) { }

    // ==========================================
    // --- MÉTODOS PRIVADOS AUXILIARES ---
    // ==========================================

    private serializeBigInt(obj: unknown): unknown {
        if (obj === null || obj === undefined) return obj;
        if (typeof obj === 'bigint') return obj.toString();
        if (obj instanceof Date) return obj.toISOString();
        if (Array.isArray(obj)) {
            return obj.map((item) => this.serializeBigInt(item));
        }
        if (typeof obj === 'object') {
            return Object.entries(obj).reduce<Record<string, unknown>>(
                (result, [key, value]) => {
                    result[key] = this.serializeBigInt(value);
                    return result;
                },
                {},
            );
        }
        return obj;
    }

    private normalizeRol(rol?: string): string {
        return rol?.toLowerCase().trim() || '';
    }

    private parseId(id: string): bigint {
        if (!id || !/^\d+$/.test(id)) {
            throw new BadRequestException('El identificador no es válido');
        }
        try {
            return BigInt(id);
        } catch {
            throw new BadRequestException('El identificador no es válido');
        }
    }

    private handleNotFound(error: unknown, message: string): never {
        if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === 'P2025'
        ) {
            throw new NotFoundException(message);
        }
        throw error;
    }

    // ==========================================
    // --- NOTICIAS ---
    // ==========================================

    async getNoticias() {
        try {
            const inicioHoy = new Date();
            inicioHoy.setHours(0, 0, 0, 0);

            const noticias = await this.prisma.noticia.findMany({
                where: {
                    activa: true,
                    OR: [
                        { fechaVencimiento: null },
                        { fechaVencimiento: { gte: inicioHoy } },
                    ],
                },
                orderBy: [{ posicion: 'asc' }, { createdAt: 'desc' }],
            });
            return this.serializeBigInt(noticias);
        } catch (error) {
            this.logger.error('Error al obtener noticias:', error);
            throw error;
        }
    }

    async crearNoticia(dto: CrearNoticiaDto, rolRaw?: string) {
        if (this.normalizeRol(rolRaw) !== 'admin') {
            throw new ForbiddenException(
                'Solo los administradores pueden crear noticias',
            );
        }

        try {
            const { fechaVencimiento, ...restoDto } = dto;
            const nuevaNoticia = await this.prisma.noticia.create({
                data: {
                    ...restoDto,
                    fechaVencimiento: fechaVencimiento
                        ? new Date(fechaVencimiento)
                        : null,
                    activa: true,
                },
            });

            // Emitir evento WebSocket a todos los usuarios conectados
            this.notificacionesGateway.emitAnuncioNuevo({
                type: 'nuevo_anuncio',
                id: nuevaNoticia.id.toString(),
                titulo: dto.titulo,
                descripcion: dto.descripcion.substring(0, 100) + '...',
                href: '/noticias',
                createdAt: new Date().toISOString(),
            });

            this.logger.log(`Noticia creada exitosamente: ${nuevaNoticia.id}`);
            return this.serializeBigInt(nuevaNoticia);
        } catch (error) {
            this.logger.error('Error al crear noticia:', error);
            throw error;
        }
    }

    async actualizarNoticia(
        id: string,
        dto: ActualizarNoticiaDto,
        rolRaw?: string,
    ) {
        if (this.normalizeRol(rolRaw) !== 'admin') {
            throw new ForbiddenException(
                'Solo los administradores pueden editar noticias',
            );
        }

        try {
            const dataToUpdate: Prisma.noticiaUpdateInput = { ...dto };
            if (dto.fechaVencimiento !== undefined) {
                dataToUpdate.fechaVencimiento = dto.fechaVencimiento
                    ? new Date(dto.fechaVencimiento)
                    : null;
            }

            const actualizada = await this.prisma.noticia.update({
                where: { id: this.parseId(id) },
                data: dataToUpdate,
            });

            this.logger.log(`Noticia actualizada: ${id}`);
            return this.serializeBigInt(actualizada);
        } catch (error) {
            return this.handleNotFound(error, 'Noticia no encontrada');
        }
    }

    async eliminarNoticia(id: string, rolRaw?: string) {
        if (this.normalizeRol(rolRaw) !== 'admin') {
            throw new ForbiddenException(
                'Solo los administradores pueden eliminar noticias',
            );
        }

        try {
            await this.prisma.noticia.delete({
                where: { id: this.parseId(id) },
            });
            this.logger.log(`Noticia eliminada: ${id}`);
            return { message: 'Noticia eliminada correctamente' };
        } catch (error) {
            return this.handleNotFound(error, 'Noticia no encontrada');
        }
    }

    // ==========================================
    // --- NOTIFICACIONES ---
    // ==========================================

    async getNotificaciones(idUsuarioRaw: string | bigint) {
        try {
            const idEmpleado = BigInt(idUsuarioRaw);

            const notificaciones = await this.prisma.notificacion.findMany({
                where: {
                    id_empleado: idEmpleado,
                },
                orderBy: {
                    creado_en: 'desc',
                },
                take: 20,
            });

            return this.serializeBigInt(notificaciones);
        } catch (error) {
            this.logger.error('Error al obtener notificaciones:', error);
            throw error;
        }
    }

    async getNotificacionesNoLeidas(idUsuarioRaw: string | bigint) {
        try {
            const idEmpleado = BigInt(idUsuarioRaw);

            const count = await this.prisma.notificacion.count({
                where: {
                    id_empleado: idEmpleado,
                    leida: false,
                },
            });

            return { noLeidas: count };
        } catch (error) {
            this.logger.error('Error al contar notificaciones no leídas:', error);
            throw error;
        }
    }

    async marcarNotificacionLeida(
        notificacionId: string,
        idUsuarioRaw: string | bigint,
    ) {
        try {
            await this.prisma.notificacion.update({
                where: {
                    id: this.parseId(notificacionId),
                    id_empleado: BigInt(idUsuarioRaw),
                },
                data: {
                    leida: true,
                },
            });
            return { message: 'Notificación marcada como leída' };
        } catch (error) {
            return this.handleNotFound(error, 'Notificación no encontrada');
        }
    }

    // ==========================================
    // --- CHISTES ---
    // ==========================================

    private async limpiarChistesExpirados() {
        try {
            const hace2Dias = new Date(Date.now() - 48 * 60 * 60 * 1000);
            await this.prisma.chiste.deleteMany({
                where: {
                    estado: 'pendiente',
                    createdAt: { lt: hace2Dias },
                },
            });
        } catch (error) {
            this.logger.error('Error al limpiar chistes expirados:', error);
        }
    }

    async getChistes(idUsuarioRaw?: string | bigint, rolRaw?: string) {
        try {
            await this.limpiarChistesExpirados();

            const hace7Dias = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
            const rol = this.normalizeRol(rolRaw);

            // Chistes aprobados dentro de los últimos 7 días (o desocultables para admin)
            const whereClause: Prisma.chisteWhereInput = rol === 'admin'
                ? {
                    OR: [
                        { estado: 'aprobado' },
                        { oculto: true },
                    ],
                }
                : {
                    estado: 'aprobado',
                    oculto: false,
                    OR: [
                        { fechaAprobacion: { gte: hace7Dias } },
                        { fechaAprobacion: null, createdAt: { gte: hace7Dias } },
                    ],
                };

            const chistes = await this.prisma.chiste.findMany({
                where: whereClause,
                include: {
                    usuarioDetalle: true,
                    _count: {
                        select: { comentarios: true },
                    },
                },
                orderBy: { id: 'desc' },
            });

            let usuarioId: bigint | null = null;
            if (idUsuarioRaw) {
                try {
                    usuarioId = BigInt(idUsuarioRaw);
                } catch {
                    usuarioId = null;
                }
            }

            // Si hay usuario autenticado, buscar su reaccion en cada chiste
            let reaccionesUsuarioMap = new Map<string, string>();
            if (usuarioId && chistes.length > 0) {
                const idsChistes = chistes.map((c) => c.id);
                const reacciones = await this.prisma.chiste_reaccion.findMany({
                    where: {
                        id_empleado: usuarioId,
                        id_chiste: { in: idsChistes },
                    },
                });
                reacciones.forEach((r) => {
                    reaccionesUsuarioMap.set(r.id_chiste.toString(), r.tipo);
                });
            }

            const chistesFormateados = chistes.map((chiste) => {
                const authorName = chiste.usuarioDetalle?.nombres
                    ? `${chiste.usuarioDetalle.nombres} ${chiste.usuarioDetalle.apellidos || ''}`.trim()
                    : 'Usuario';
                const initials = chiste.usuarioDetalle?.nombres
                    ? chiste.usuarioDetalle.nombres
                        .split(' ')
                        .map((n) => n[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase()
                    : 'U';

                return {
                    ...this.serializeBigInt(chiste) as Record<string, unknown>,
                    author: authorName,
                    initials,
                    photo: chiste.usuarioDetalle?.url_foto_perfil || null,
                    totalComentarios: chiste._count.comentarios,
                    miReaccion: reaccionesUsuarioMap.get(chiste.id.toString()) || null,
                };
            });

            // Chiste pendiente propio (si el usuario subió uno recientemente)
            let miChistePendiente: Record<string, unknown> | null = null;
            if (usuarioId) {
                const pendiente = await this.prisma.chiste.findFirst({
                    where: {
                        id_empleado: usuarioId,
                        estado: 'pendiente',
                    },
                    include: { usuarioDetalle: true },
                    orderBy: { id: 'desc' },
                });
                if (pendiente) {
                    miChistePendiente = this.serializeBigInt({
                        ...pendiente,
                        author: `${pendiente.usuarioDetalle?.nombres || ''} ${pendiente.usuarioDetalle?.apellidos || ''}`.trim(),
                        photo: pendiente.usuarioDetalle?.url_foto_perfil || null,
                    }) as Record<string, unknown>;
                }
            }

            // Conteo de solicitudes pendientes para admin
            let solicitudesPendientesCount = 0;
            if (rol === 'admin') {
                solicitudesPendientesCount = await this.prisma.chiste.count({
                    where: { estado: 'pendiente' },
                });
            }

            return {
                chistes: chistesFormateados,
                miChistePendiente,
                solicitudesPendientesCount,
            };
        } catch (error) {
            this.logger.error('Error al obtener chistes:', error);
            throw error;
        }
    }

    async crearChiste(
        dto: CrearChisteDto,
        idUsuarioRaw: string | bigint,
        rolRaw?: string,
    ) {
        let usuarioId: bigint;
        try {
            usuarioId = BigInt(idUsuarioRaw);
        } catch {
            throw new BadRequestException('El usuario no es válido');
        }

        const usuarioExiste = await this.prisma.usuario_detalle.findUnique({
            where: { id_empleado: usuarioId },
        });

        if (!usuarioExiste) {
            throw new NotFoundException('Usuario no encontrado');
        }

        const rol = this.normalizeRol(rolRaw);
        let estado: EstadoChiste = 'pendiente';
        let motivoRevision: string | null = 'Pendiente de revisión por administración.';
        let fechaAprobacion: Date | null = null;

        if (rol === 'admin') {
            estado = 'aprobado';
            motivoRevision = null;
            fechaAprobacion = new Date();
        } else {
            const textoLower = dto.text.toLowerCase();
            const palabraInapropiada = BANNED_WORDS.find((palabra) =>
                textoLower.includes(palabra),
            );
            if (palabraInapropiada) {
                estado = 'rechazado';
                motivoRevision = `Contiene palabra no permitida: ${palabraInapropiada}.`;
            }
        }

        try {
            const nuevoChiste = await this.prisma.chiste.create({
                data: {
                    text: dto.text,
                    rolAutor: rol,
                    estado,
                    motivoRevision,
                    fechaAprobacion,
                    usuarioDetalle: {
                        connect: { id_empleado: usuarioId },
                    },
                },
                include: { usuarioDetalle: true },
            });

            const serializado = {
                ...this.serializeBigInt(nuevoChiste) as Record<string, unknown>,
                author: `${nuevoChiste.usuarioDetalle?.nombres || ''} ${nuevoChiste.usuarioDetalle?.apellidos || ''}`.trim(),
                photo: nuevoChiste.usuarioDetalle?.url_foto_perfil || null,
            };

            this.notificacionesGateway.emitChisteCreado(serializado);
            this.logger.log(`Chiste creado por usuario ${usuarioId}: ${nuevoChiste.id}`);
            return serializado;
        } catch (error) {
            this.logger.error('Error al crear chiste:', error);
            throw error;
        }
    }

    async cancelarChistePropio(id: string, idUsuarioRaw: string | bigint) {
        const usuarioId = BigInt(idUsuarioRaw);
        const chisteId = this.parseId(id);

        const chiste = await this.prisma.chiste.findUnique({
            where: { id: chisteId },
        });

        if (!chiste) throw new NotFoundException('Chiste no encontrado');
        if (chiste.id_empleado !== usuarioId) {
            throw new ForbiddenException('No puedes cancelar un chiste que no creaste');
        }
        if (chiste.estado !== 'pendiente') {
            throw new BadRequestException('Solo se pueden cancelar chistes pendientes de aprobación');
        }

        await this.prisma.chiste.delete({ where: { id: chisteId } });
        this.notificacionesGateway.emitChisteEliminado({ id, id_empleado: usuarioId.toString() });
        return { message: 'Chiste cancelado correctamente' };
    }

    async getSolicitudesChistes(rolRaw?: string) {
        if (this.normalizeRol(rolRaw) !== 'admin') {
            throw new ForbiddenException('Solo los administradores pueden ver las solicitudes');
        }

        await this.limpiarChistesExpirados();

        const solicitudes = await this.prisma.chiste.findMany({
            where: { estado: 'pendiente' },
            include: { usuarioDetalle: true },
            orderBy: { id: 'desc' },
        });

        const formateadas = solicitudes.map((chiste) => ({
            ...this.serializeBigInt(chiste) as Record<string, unknown>,
            author: `${chiste.usuarioDetalle?.nombres || ''} ${chiste.usuarioDetalle?.apellidos || ''}`.trim(),
            photo: chiste.usuarioDetalle?.url_foto_perfil || null,
        }));

        return {
            solicitudes: formateadas,
            total: solicitudes.length,
        };
    }

    async cambiarEstadoChiste(
        id: string,
        estado: 'aprobado' | 'rechazado' | 'oculto',
        rolRaw?: string,
    ) {
        if (this.normalizeRol(rolRaw) !== 'admin') {
            throw new ForbiddenException('Solo los administradores pueden revisar chistes');
        }

        const chisteId = this.parseId(id);

        try {
            const dataUpdate: Prisma.chisteUpdateInput = {
                estado: estado === 'oculto' ? undefined : estado,
                oculto: estado === 'oculto' ? true : false,
                motivoRevision: estado === 'rechazado' ? 'Rechazado por administración.' : null,
            };

            if (estado === 'aprobado') {
                dataUpdate.fechaAprobacion = new Date();
            }

            const chisteActualizado = await this.prisma.chiste.update({
                where: { id: chisteId },
                data: dataUpdate,
                include: { usuarioDetalle: true },
            });

            const serializado = {
                ...this.serializeBigInt(chisteActualizado) as Record<string, unknown>,
                author: `${chisteActualizado.usuarioDetalle?.nombres || ''} ${chisteActualizado.usuarioDetalle?.apellidos || ''}`.trim(),
                photo: chisteActualizado.usuarioDetalle?.url_foto_perfil || null,
            };

            this.notificacionesGateway.emitChisteEstadoCambiado(serializado);
            this.logger.log(`Chiste ${id} cambiado a estado: ${estado}`);
            return serializado;
        } catch (error) {
            return this.handleNotFound(error, 'Chiste no encontrado');
        }
    }

    async reaccionarChiste(
        id: string,
        tipo: 'like' | 'dislike',
        idUsuarioRaw: string | bigint,
    ) {
        const usuarioId = BigInt(idUsuarioRaw);
        const chisteId = this.parseId(id);

        const chiste = await this.prisma.chiste.findUnique({
            where: { id: chisteId },
        });
        if (!chiste) throw new NotFoundException('Chiste no encontrado');

        const reaccionExistente = await this.prisma.chiste_reaccion.findUnique({
            where: {
                id_chiste_id_empleado: {
                    id_chiste: chisteId,
                    id_empleado: usuarioId,
                },
            },
        });

        let likes = chiste.likes;
        let dislikes = chiste.dislikes;
        let nuevaReaccion: string | null = tipo;

        if (reaccionExistente) {
            if (reaccionExistente.tipo === tipo) {
                // Quitar reacción
                await this.prisma.chiste_reaccion.delete({
                    where: { id: reaccionExistente.id },
                });
                if (tipo === 'like') likes = Math.max(0, likes - 1);
                else dislikes = Math.max(0, dislikes - 1);
                nuevaReaccion = null;
            } else {
                // Cambiar tipo de reacción (de like a dislike o viceversa)
                await this.prisma.chiste_reaccion.update({
                    where: { id: reaccionExistente.id },
                    data: { tipo },
                });
                if (tipo === 'like') {
                    likes += 1;
                    dislikes = Math.max(0, dislikes - 1);
                } else {
                    dislikes += 1;
                    likes = Math.max(0, dislikes - 1);
                }
            }
        } else {
            // Crear nueva reacción
            await this.prisma.chiste_reaccion.create({
                data: {
                    id_chiste: chisteId,
                    id_empleado: usuarioId,
                    tipo,
                },
            });
            if (tipo === 'like') likes += 1;
            else dislikes += 1;
        }

        const actualizado = await this.prisma.chiste.update({
            where: { id: chisteId },
            data: { likes, dislikes },
        });

        const resultPayload = {
            id: actualizado.id.toString(),
            likes: actualizado.likes,
            dislikes: actualizado.dislikes,
            id_empleado: usuarioId.toString(),
            tipo: nuevaReaccion,
        };

        this.notificacionesGateway.emitChisteReaccionado(resultPayload);
        return resultPayload;
    }

    async getComentariosChiste(id: string) {
        const chisteId = this.parseId(id);
        const comentarios = await this.prisma.chiste_comentario.findMany({
            where: { id_chiste: chisteId },
            include: { usuario: true },
            orderBy: { createdAt: 'asc' },
        });

        const formateados = comentarios.map((c) => ({
            ...this.serializeBigInt(c) as Record<string, unknown>,
            author: `${c.usuario?.nombres || ''} ${c.usuario?.apellidos || ''}`.trim(),
            photo: c.usuario?.url_foto_perfil || null,
        }));

        return formateados;
    }

    async agregarComentarioChiste(
        id: string,
        comentario: string,
        idUsuarioRaw: string | bigint,
    ) {
        if (!comentario || !comentario.trim()) {
            throw new BadRequestException('El comentario no puede estar vacío');
        }

        const usuarioId = BigInt(idUsuarioRaw);
        const chisteId = this.parseId(id);

        const chiste = await this.prisma.chiste.findUnique({
            where: { id: chisteId },
        });
        if (!chiste) throw new NotFoundException('Chiste no encontrado');

        const nuevoComentario = await this.prisma.chiste_comentario.create({
            data: {
                id_chiste: chisteId,
                id_empleado: usuarioId,
                comentario: comentario.trim(),
            },
            include: { usuario: true },
        });

        const formateado = {
            ...this.serializeBigInt(nuevoComentario) as Record<string, unknown>,
            author: `${nuevoComentario.usuario?.nombres || ''} ${nuevoComentario.usuario?.apellidos || ''}`.trim(),
            photo: nuevoComentario.usuario?.url_foto_perfil || null,
        };

        this.notificacionesGateway.emitChisteComentarioCreado(formateado);
        return formateado;
    }

    // ==========================================
    // --- CUMPLEAÑOS ---
    // ==========================================

    async findCumpleanos() {
        try {
            const rawCumpleanos = await this.prisma.usuario_detalle.findMany({
                where: {
                    fecha_nacimiento: {
                        not: null,
                    },
                },
                select: {
                    id_empleado: true,
                    nombres: true,
                    apellidos: true,
                    fecha_nacimiento: true,
                    url_foto_perfil: true,
                    campana: {
                        select: {
                            nombre: true,
                        },
                    },
                    usuario: {
                        select: {
                            estado: true,
                        },
                    },
                },
            });

            const cumpleanos = rawCumpleanos.filter((emp) => {
                const estado = (emp.usuario?.estado ?? '')
                    .toString()
                    .trim()
                    .toLowerCase();
                if (estado === 'inactivo') return false;
                return true;
            });

            const formatted = cumpleanos.map((emp) => {
                const fechaNacimiento = emp.fecha_nacimiento
                    ? emp.fecha_nacimiento.toISOString().split('T')[0]
                    : null;

                return {
                    id: emp.id_empleado.toString(),
                    nombre: emp.nombres,
                    apellidos: emp.apellidos,
                    area: emp.campana?.nombre || 'General',
                    photo: emp.url_foto_perfil || null,
                    fechaNacimiento,
                };
            });

            return this.serializeBigInt(formatted);
        } catch (error) {
            this.logger.error('Error al obtener cumpleaños:', error);
            throw error;
        }
    }

    // ==========================================
    // --- ELIMINAR CHISTES ---
    // ==========================================

    async eliminarChiste(id: string, rolRaw?: string) {
        if (this.normalizeRol(rolRaw) !== 'admin') {
            throw new ForbiddenException(
                'Solo los administradores pueden eliminar chistes',
            );
        }

        try {
            await this.prisma.chiste.delete({
                where: { id: this.parseId(id) },
            });
            this.logger.log(`Chiste eliminado: ${id}`);
            return { message: 'Chiste eliminado correctamente' };
        } catch (error) {
            return this.handleNotFound(error, 'Chiste no encontrado');
        }
    }

    async eliminarTodosLosChistes(rolRaw?: string) {
        if (this.normalizeRol(rolRaw) !== 'admin') {
            throw new ForbiddenException(
                'Solo los administradores pueden eliminar todos los chistes',
            );
        }

        try {
            await this.prisma.chiste.deleteMany({});
            this.logger.log('Todos los chistes han sido eliminados');
            return {
                message: 'Todos los chistes han sido eliminados para el nuevo mes',
            };
        } catch (error) {
            this.logger.error('Error al eliminar todos los chistes:', error);
            throw error;
        }
    }
}