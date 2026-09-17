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

    async getChistes(rolRaw?: string) {
        try {
            const rol = this.normalizeRol(rolRaw);
            const whereCondition: Prisma.chisteWhereInput =
                rol === 'admin'
                    ? { estado: { in: ['aprobado', 'pendiente'] } }
                    : { estado: 'aprobado' };

            const chistes = await this.prisma.chiste.findMany({
                where: whereCondition,
                include: {
                    usuarioDetalle: true,
                },
                orderBy: { id: 'desc' },
            });

            // Mapear para incluir el nombre real del autor
            const chistesConAutor = chistes.map((chiste) => ({
                ...chiste,
                author: chiste.usuarioDetalle?.nombres
                    ? `${chiste.usuarioDetalle.nombres} ${chiste.usuarioDetalle.apellidos || ''}`.trim()
                    : 'Usuario',
                initials: chiste.usuarioDetalle?.nombres
                    ? chiste.usuarioDetalle.nombres
                        .split(' ')
                        .map((n) => n[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase()
                    : 'U',
            }));

            return this.serializeBigInt(chistesConAutor);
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

        // Verificar que el usuario existe
        const usuarioExiste = await this.prisma.usuario_detalle.findUnique({
            where: { id_empleado: usuarioId },
        });

        if (!usuarioExiste) {
            throw new NotFoundException('Usuario no encontrado');
        }

        const rol = this.normalizeRol(rolRaw);
        let estado: EstadoChiste = 'pendiente';
        let motivoRevision: string | null = 'Pendiente de revisión por administración.';

        if (rol === 'admin') {
            estado = 'aprobado';
            motivoRevision = null;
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
                    usuarioDetalle: {
                        connect: { id_empleado: usuarioId },
                    },
                },
            });

            this.logger.log(`Chiste creado por usuario ${usuarioId}: ${nuevoChiste.id}`);
            return this.serializeBigInt(nuevoChiste);
        } catch (error) {
            this.logger.error('Error al crear chiste:', error);
            throw error;
        }
    }

    async cambiarEstadoChiste(
        id: string,
        estado: 'aprobado' | 'rechazado',
        rolRaw?: string,
    ) {
        if (this.normalizeRol(rolRaw) !== 'admin') {
            throw new ForbiddenException(
                'Solo los administradores pueden revisar chistes',
            );
        }

        const motivoRevision =
            estado === 'rechazado' ? 'Rechazado por administración.' : null;

        try {
            const chisteActualizado = await this.prisma.chiste.update({
                where: { id: this.parseId(id) },
                data: {
                    estado,
                    motivoRevision,
                },
            });

            this.logger.log(`Chiste ${id} cambiado a estado: ${estado}`);
            return this.serializeBigInt(chisteActualizado);
        } catch (error) {
            return this.handleNotFound(error, 'Chiste no encontrado');
        }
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
                // ✅ Prisma ya devuelve fecha_nacimiento como medianoche UTC del
                // día correcto (columna `date` de Postgres, sin hora). Restarle
                // el offset de timezone del SERVIDOR (getTimezoneOffset) lo
                // corría un día hacia atrás para timezones detrás de UTC como
                // Perú (UTC-5) - por eso un cumpleaños del 15 aparecía como 14.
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