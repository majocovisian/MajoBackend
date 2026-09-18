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

    private get db(): any {
        return this.prisma;
    }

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
        const lower = rol?.toLowerCase().trim() || '';
        if (lower.includes('admin') || lower.includes('administrador')) return 'admin';
        return lower;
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

    private async ensureUsuarioDetalle(usuarioId: bigint) {
        let detalle = await this.db.usuario_detalle.findUnique({
            where: { id_empleado: usuarioId },
        });

        if (!detalle) {
            const userObj = await this.db.usuario.findUnique({
                where: { id: usuarioId },
            });
            if (!userObj) {
                throw new NotFoundException('Usuario no encontrado');
            }
            const primerRol = await this.db.rol.findFirst();
            if (!primerRol) {
                throw new BadRequestException('No existe un rol configurado en la base de datos');
            }
            detalle = await this.db.usuario_detalle.create({
                data: {
                    usuario: { connect: { id: usuarioId } },
                    nombres: userObj.usuario || 'Usuario',
                    apellidos: '',
                    rol: { connect: { id: primerRol.id } },
                },
            });
        }
        return detalle;
    }

    private formatChiste(chiste: any, miReaccion: string | null = null) {
        const nombres = chiste.usuarioDetalle?.nombres;
        const apellidos = chiste.usuarioDetalle?.apellidos || '';
        const author = nombres ? `${nombres} ${apellidos}`.trim() : 'Usuario';
        const initials = nombres
            ? nombres
                .split(' ')
                .map((n: string) => n[0])
                .join('')
                .slice(0, 2)
                .toUpperCase()
            : 'U';

        const totalComentarios = chiste.comentarios?.length ?? chiste._count?.comentarios ?? 0;

        const base = this.serializeBigInt(chiste) as Record<string, unknown>;
        delete base.comentarios;
        delete base._count;
        delete base.usuarioDetalle;

        return {
            ...base,
            author,
            initials,
            photo: chiste.usuarioDetalle?.url_foto_perfil || null,
            totalComentarios,
            miReaccion,
        };
    }

    // ==========================================
    // --- NOTICIAS ---
    // ==========================================

    async getNoticias() {
        try {
            const inicioHoy = new Date();
            inicioHoy.setHours(0, 0, 0, 0);

            const noticias = await this.db.noticia.findMany({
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
            const nuevaNoticia = await this.db.noticia.create({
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
            const dataToUpdate: any = { ...dto };
            if (dto.fechaVencimiento !== undefined) {
                dataToUpdate.fechaVencimiento = dto.fechaVencimiento
                    ? new Date(dto.fechaVencimiento)
                    : null;
            }

            const actualizada = await this.db.noticia.update({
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
            await this.db.noticia.delete({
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

            const notificaciones = await this.db.notificacion.findMany({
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

            const count = await this.db.notificacion.count({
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
            await this.db.notificacion.update({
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
            await this.db.chiste.deleteMany({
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
            const whereClause: any = rol === 'admin'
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

            const chistes = await this.db.chiste.findMany({
                where: whereClause,
                include: {
                    usuarioDetalle: true,
                    comentarios: { select: { id: true } },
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

            // Si hay usuario autenticado, buscar su reacción en cada chiste
            let reaccionesUsuarioMap = new Map<string, string>();
            if (usuarioId && chistes.length > 0) {
                const idsChistes = chistes.map((c: any) => c.id);
                const reacciones = await this.db.chiste_reaccion.findMany({
                    where: {
                        id_empleado: usuarioId,
                        id_chiste: { in: idsChistes },
                    },
                });
                reacciones.forEach((r: any) => {
                    reaccionesUsuarioMap.set(r.id_chiste.toString(), r.tipo);
                });
            }

            const chistesFormateados = chistes.map((chiste: any) =>
                this.formatChiste(
                    chiste,
                    reaccionesUsuarioMap.get(chiste.id.toString()) || null,
                ),
            );

            // Chiste pendiente propio (si el usuario subió uno recientemente)
            let miChistePendiente: Record<string, unknown> | null = null;
            if (usuarioId) {
                const pendiente = await this.db.chiste.findFirst({
                    where: {
                        id_empleado: usuarioId,
                        estado: 'pendiente',
                    },
                    include: { usuarioDetalle: true, comentarios: { select: { id: true } } },
                    orderBy: { id: 'desc' },
                });
                if (pendiente) {
                    miChistePendiente = this.formatChiste(pendiente);
                }
            }

            // Conteo de solicitudes pendientes para admin
            let solicitudesPendientesCount = 0;
            if (rol === 'admin') {
                solicitudesPendientesCount = await this.db.chiste.count({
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

        await this.ensureUsuarioDetalle(usuarioId);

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
            const nuevoChiste = await this.db.chiste.create({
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
                include: { usuarioDetalle: true, comentarios: { select: { id: true } } },
            });

            const serializado = this.formatChiste(nuevoChiste);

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

        const chiste = await this.db.chiste.findUnique({
            where: { id: chisteId },
        });

        if (!chiste) throw new NotFoundException('Chiste no encontrado');
        if (chiste.id_empleado !== usuarioId) {
            throw new ForbiddenException('No puedes cancelar un chiste que no creaste');
        }
        if (chiste.estado !== 'pendiente') {
            throw new BadRequestException('Solo se pueden cancelar chistes pendientes de aprobación');
        }

        await this.db.chiste.delete({ where: { id: chisteId } });
        this.notificacionesGateway.emitChisteEliminado({ id, id_empleado: usuarioId.toString() });
        return { message: 'Chiste cancelado correctamente' };
    }

    async getSolicitudesChistes(rolRaw?: string) {
        if (this.normalizeRol(rolRaw) !== 'admin') {
            throw new ForbiddenException('Solo los administradores pueden ver las solicitudes');
        }

        await this.limpiarChistesExpirados();

        const solicitudes = await this.db.chiste.findMany({
            where: { estado: 'pendiente' },
            include: { usuarioDetalle: true, comentarios: { select: { id: true } } },
            orderBy: { id: 'desc' },
        });

        const formateadas = solicitudes.map((chiste: any) => this.formatChiste(chiste));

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
            const dataUpdate: any = {
                oculto: estado === 'oculto',
                motivoRevision: estado === 'rechazado' ? 'Rechazado por administración.' : null,
            };

            if (estado !== 'oculto') {
                dataUpdate.estado = estado;
            }

            if (estado === 'aprobado') {
                dataUpdate.fechaAprobacion = new Date();
            }

            const chisteActualizado = await this.db.chiste.update({
                where: { id: chisteId },
                data: dataUpdate,
                include: { usuarioDetalle: true, comentarios: { select: { id: true } } },
            });

            const serializado = this.formatChiste(chisteActualizado);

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

        await this.ensureUsuarioDetalle(usuarioId);

        const chiste = await this.db.chiste.findUnique({
            where: { id: chisteId },
        });
        if (!chiste) throw new NotFoundException('Chiste no encontrado');

        const reaccionExistente = await this.db.chiste_reaccion.findUnique({
            where: {
                id_chiste_id_empleado: {
                    id_chiste: chisteId,
                    id_empleado: usuarioId,
                },
            },
        });

        let nuevaReaccion: string | null = tipo;

        if (reaccionExistente) {
            if (reaccionExistente.tipo === tipo) {
                // Quitar reacción del usuario
                await this.db.chiste_reaccion.delete({
                    where: { id: reaccionExistente.id },
                });
                nuevaReaccion = null;
            } else {
                // Cambiar tipo de reacción (de like a dislike o viceversa)
                await this.db.chiste_reaccion.update({
                    where: { id: reaccionExistente.id },
                    data: { tipo },
                });
            }
        } else {
            // Crear nueva reacción
            await this.db.chiste_reaccion.create({
                data: {
                    id_chiste: chisteId,
                    id_empleado: usuarioId,
                    tipo,
                },
            });
        }

        // Conteo exacto (Ground Truth) desde la tabla de reacciones
        const totalLikes = await this.db.chiste_reaccion.count({
            where: { id_chiste: chisteId, tipo: 'like' },
        });
        const totalDislikes = await this.db.chiste_reaccion.count({
            where: { id_chiste: chisteId, tipo: 'dislike' },
        });

        const actualizado = await this.db.chiste.update({
            where: { id: chisteId },
            data: { likes: totalLikes, dislikes: totalDislikes },
        });

        const resultPayload = {
            id: actualizado.id.toString(),
            id_chiste: actualizado.id.toString(),
            likes: totalLikes,
            dislikes: totalDislikes,
            id_empleado: usuarioId.toString(),
            tipo: nuevaReaccion,
            miReaccion: nuevaReaccion,
        };

        this.notificacionesGateway.emitChisteReaccionado(resultPayload);
        return resultPayload;
    }

    async getComentariosChiste(id: string) {
        const chisteId = this.parseId(id);
        const comentarios = await this.db.chiste_comentario.findMany({
            where: { id_chiste: chisteId },
            include: { usuario: true },
            orderBy: { createdAt: 'asc' },
        });

        const formateados = comentarios.map((c: any) => {
            const nombres = c.usuario?.nombres;
            const apellidos = c.usuario?.apellidos || '';
            const author = nombres ? `${nombres} ${apellidos}`.trim() : 'Usuario';
            const initials = nombres
                ? nombres.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase()
                : 'U';

            return {
                ...this.serializeBigInt(c) as Record<string, unknown>,
                author,
                initials,
                photo: c.usuario?.url_foto_perfil || null,
            };
        });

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

        await this.ensureUsuarioDetalle(usuarioId);

        const chiste = await this.db.chiste.findUnique({
            where: { id: chisteId },
        });
        if (!chiste) throw new NotFoundException('Chiste no encontrado');

        const nuevoComentario = await this.db.chiste_comentario.create({
            data: {
                id_chiste: chisteId,
                id_empleado: usuarioId,
                comentario: comentario.trim(),
            },
            include: { usuario: true },
        });

        const nombres = nuevoComentario.usuario?.nombres;
        const apellidos = nuevoComentario.usuario?.apellidos || '';
        const author = nombres ? `${nombres} ${apellidos}`.trim() : 'Usuario';
        const initials = nombres
            ? nombres.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase()
            : 'U';

        const formateado = {
            ...this.serializeBigInt(nuevoComentario) as Record<string, unknown>,
            author,
            initials,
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
            const rawCumpleanos = await this.db.usuario_detalle.findMany({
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

            const cumpleanos = rawCumpleanos.filter((emp: any) => {
                const estado = (emp.usuario?.estado ?? '')
                    .toString()
                    .trim()
                    .toLowerCase();
                if (estado === 'inactivo') return false;
                return true;
            });

            const formatted = cumpleanos.map((emp: any) => {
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
            await this.db.chiste.delete({
                where: { id: this.parseId(id) },
            });
            this.notificacionesGateway.emitChisteEliminado({ id });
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
            await this.db.chiste.deleteMany({});
            this.notificacionesGateway.emitChisteEliminado({ id: 'all' });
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