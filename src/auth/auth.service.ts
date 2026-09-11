import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from './interfaces/jwt-payload.interface';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
  ) { }

  private async findUserByLogin(usuario: string) {
    const uClean = (usuario ?? '').trim();
    try {
      return await this.prisma.usuario.findFirst({
        where: {
          OR: [
            { usuario: { equals: uClean, mode: 'insensitive' } },
            { correo_empresarial: { equals: uClean, mode: 'insensitive' } },
          ],
        },
        include: {
          usuario_detalle: {
            select: {
              id_empleado: true,
              rol: { select: { nombre: true } },
            },
          },
        },
      });
    } catch (error) {
      const message = String((error as Error)?.message ?? '');
      if (!message.includes('does not exist') && !message.includes('column')) {
        throw error;
      }

      const columnas =
        (await this.prisma.$queryRaw<Array<{ column_name: string }>>`
        SELECT column_name
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'usuario'
      `) ?? [];

      const nombres = columnas.map((c) => c.column_name);
      const lookupField = nombres.includes('usuario')
        ? 'usuario'
        : nombres.includes('correo_empresarial')
          ? 'correo_empresarial'
          : null;

      if (!lookupField) {
        throw new UnauthorizedException(
          'La base de datos no tiene una columna de usuario válida para iniciar sesión.',
        );
      }

      const rows = await this.prisma.$queryRaw<Array<any>>`
        SELECT *
        FROM usuario
        WHERE ${this.prisma.$queryRaw`1 = 1`} IS NOT NULL
      `;

      const match = rows.find((row) => {
        const fieldValue = String(row?.[lookupField] ?? '').trim().toLowerCase();
        return fieldValue === uClean.toLowerCase();
      });

      if (!match) {
        return null;
      }

      const detalle = await this.prisma.$queryRaw<Array<any>>`
        SELECT ud.id_empleado, r.nombre
        FROM usuario_detalle ud
        LEFT JOIN rol r ON r.id = ud.id_rol
        WHERE ud.id_empleado = ${Number(match.id)}
        LIMIT 1
      `;

      return {
        ...match,
        usuario: match.usuario ?? match.correo_empresarial ?? usuario,
        estado: match.estado ?? 'activo',
        password: match.password,
        motivo_rechazo: match.motivo_rechazo,
        usuario_detalle: detalle?.[0]
          ? {
            id_empleado: detalle[0].id_empleado,
            rol: { nombre: detalle[0].nombre ?? 'empleado' },
          }
          : null,
      };
    }
  }

  async validateUser(usuario: string, pass: string): Promise<JwtPayload> {
    console.log('🔍 [1] Buscando usuario:', usuario);

    const user = await this.findUserByLogin(usuario);
    console.log(' [2] Usuario encontrado:', user ? 'SÍ' : 'NO');

    if (!user) {
      console.error('❌ [3] Usuario no existe en la BD');
      throw new UnauthorizedException('Usuario o contraseña incorrectos');
    }

    console.log('🔍 [4] Estado del usuario:', user.estado);
    console.log('🔍 [5] Password en BD:', `[${user.password}]`);
    console.log('🔍 [6] Password ingresado:', `[${pass}]`);
    console.log('🔍 [7] Longitud BD:', user.password.length, '| Longitud input:', pass.length);

    if (user.estado === 'pendiente') {
      throw new UnauthorizedException('Tu cuenta está pendiente de aprobación por administración');
    }

    if (user.estado === 'rechazado') {
      throw new UnauthorizedException(
        user.motivo_rechazo ? `Solicitud rechazada: ${user.motivo_rechazo}` : 'Tu solicitud fue rechazada',
      );
    }

    if (user.estado !== 'activo') {
      throw new UnauthorizedException('Tu cuenta no está activa');
    }

    // ✅ CORRECCIÓN: Usar trim() para eliminar espacios en blanco
    const userPassword = String(user.password).trim();
    const inputPassword = String(pass).trim();

    console.log('🔍 [8] Password BD (trim):', `[${userPassword}]`);
    console.log('🔍 [9] Password input (trim):', `[${inputPassword}]`);

    if (userPassword !== inputPassword) {
      console.error('❌ [10] Password NO coincide');
      throw new UnauthorizedException('Usuario o contraseña incorrectos');
    }

    console.log('✅ [11] Login exitoso para:', user.usuario);

    return {
      id: Number(user.id),
      usuario: String(user.usuario),
      rol: String(user.usuario_detalle?.rol?.nombre || 'empleado'),
      id_empleado: Number(user.usuario_detalle?.id_empleado || 0),
      cargo: user.usuario_detalle?.tipo_empleado?.nombre ?? null,
    };
  }

  // TU CÓDIGO ORIGINAL CONSERVADO INTACTO
  login(user: JwtPayload) {
    const payload: JwtPayload = {
      id: user.id,
      usuario: user.usuario,
      rol: user.rol,
      id_empleado: user.id_empleado,
      cargo: user.cargo ?? null,
    };

    return {
      access_token: this.jwtService.sign(payload, { expiresIn: '8h' }),
    };
  }

  // TU CÓDIGO ORIGINAL CONSERVADO INTACTO
  async getFullProfile(id: number) {
    const user = await this.prisma.usuario.findUnique({
      where: { id },
      include: {
        usuario_detalle: {
          select: {
            nombres: true,
            apellidos: true,
            url_foto_perfil: true,
            tipo_empleado: { select: { nombre: true } },
          },
        },
      },
    });

    const photoUrl = user?.usuario_detalle?.url_foto_perfil
      ? user.usuario_detalle.url_foto_perfil
      : '/uploads/images/perfildefault.png';

    return {
      nombres: user?.usuario_detalle?.nombres ?? '',
      apellidos: user?.usuario_detalle?.apellidos ?? '',
      photoUrl: photoUrl,
      cargo: user?.usuario_detalle?.tipo_empleado?.nombre ?? null,
      permiso_chat_admin: user?.permiso_chat_admin ?? false,
      es_admin_chat: user?.es_admin_chat ?? false,
    };
  }
}
