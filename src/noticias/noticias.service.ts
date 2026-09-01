import {
    Injectable,
    NotFoundException,
    ForbiddenException,
    BadRequestException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CrearNoticiaDto } from './dto/crear-noticia.dto';
import { ActualizarNoticiaDto } from './dto/actualizar-noticia.dto';
import { CrearChisteDto } from './dto/crear-chiste.dto';

const BANNED_WORDS = ['groseria', 'insulto', 'ofensa'];

export type EstadoChiste = 'aprobado' | 'pendiente' | 'rechazado';

@Injectable()
export class NoticiasService {
    constructor(private readonly prisma: PrismaService) { }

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

    // --- NOTICIAS ---

    async getNoticias() {
        const noticias = await this.prisma.noticia.findMany({
            where: {
                activa: true,
                OR: [
                    { fechaVencimiento: null },
                    { fechaVencimiento: { gte: new Date() } },
                ],
            },
            orderBy: [{ posicion: 'asc' }, { createdAt: 'desc' }],
        });

        return this.serializeBigInt(noticias);
    }

    async crearNoticia(dto: CrearNoticiaDto, rolRaw?: string) {
        if (this.normalizeRol(rolRaw) !== 'admin') {
            throw new ForbiddenException(
                'Solo los administradores pueden crear noticias',
            );
        }

        // Extraemos fechaVencimiento para no esparcirla como string en el data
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

        return this.serializeBigInt(nuevaNoticia);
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

            return { message: 'Noticia eliminada correctamente' };
        } catch (error) {
            return this.handleNotFound(error, 'Noticia no encontrada');
        }
    }

    // --- CHISTES ---

    async getChistes(rolRaw?: string) {
        const rol = this.normalizeRol(rolRaw);

        const whereCondition: Prisma.chisteWhereInput =
            rol === 'admin'
                ? { estado: { in: ['aprobado', 'pendiente'] } }
                : { estado: 'aprobado' };

        const chistes = await this.prisma.chiste.findMany({
            where: whereCondition,
            include: {
                usuario: true,
            },
            orderBy: { id: 'desc' },
        });

        return this.serializeBigInt(chistes);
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

        return this.serializeBigInt(nuevoChiste);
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

            return this.serializeBigInt(chisteActualizado);
        } catch (error) {
            return this.handleNotFound(error, 'Chiste no encontrado');
        }
    }

    async reaccionarChiste(id: string, tipo: 'likes' | 'dislikes') {
        if (!['likes', 'dislikes'].includes(tipo)) {
            throw new BadRequestException('Tipo de reacción no válido');
        }

        try {
            const chiste = await this.prisma.chiste.update({
                where: { id: this.parseId(id) },
                data: {
                    [tipo]: { increment: 1 },
                },
            });

            return this.serializeBigInt(chiste);
        } catch (error) {
            return this.handleNotFound(error, 'Chiste no encontrado');
        }
    }

    // --- CUMPLEAÑOS ---

    async findCumpleanos() {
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
            const estado = (emp.usuario?.estado ?? '').toString().trim().toLowerCase();
            if (estado === 'inactivo') return false;

            return true;
        });

        const formatted = cumpleanos.map((emp) => {
            const fechaNacimiento = emp.fecha_nacimiento
                ? new Date(emp.fecha_nacimiento.getTime() - (emp.fecha_nacimiento.getTimezoneOffset() * 60000))
                    .toISOString()
                    .split('T')[0]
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
    }

    // --- NUEVO: Eliminar un chiste individualmente de la BD ---
    async eliminarChiste(id: string, rolRaw?: string) {
        if (this.normalizeRol(rolRaw) !== 'admin') {
            throw new ForbiddenException('Solo los administradores pueden eliminar chistes');
        }

        try {
            await this.prisma.chiste.delete({
                where: { id: this.parseId(id) },
            });

            return { message: 'Chiste eliminado correctamente' };
        } catch (error) {
            return this.handleNotFound(error, 'Chiste no encontrado');
        }
    }

    // --- NUEVO: Eliminar TODOS los chistes de la BD para el reinicio mensual ---
    async eliminarTodosLosChistes(rolRaw?: string) {
        if (this.normalizeRol(rolRaw) !== 'admin') {
            throw new ForbiddenException('Solo los administradores pueden eliminar todos los chistes');
        }

        // Si tienes restricciones de llaves foráneas con reacciones, Prisma permite un deleteMany directo
        await this.prisma.chiste.deleteMany({});

        return { message: 'Todos los chistes han sido eliminados para el nuevo mes' };
    }
}