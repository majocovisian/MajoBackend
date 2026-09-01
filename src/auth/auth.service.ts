import { Injectable, UnauthorizedException } from '@nestjs/common'; // <-- SE AGREGÓ: UnauthorizedException
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from './interfaces/jwt-payload.interface';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
  ) {}

  // <-- SE CAMBIÓ: Se quitó el "| null" porque ahora lanzamos excepciones específicas
  async validateUser(usuario: string, pass: string): Promise<JwtPayload> {
    const user = await this.prisma.usuario.findUnique({
      where: { usuario },
      include: {
        usuario_detalle: {
          select: {
            id_empleado: true,
            rol: { select: { nombre: true } },
            tipo_empleado: { select: { nombre: true } },
          },
        },
      },
    });

    // 1. Usuario no existe
    if (!user) {
      throw new UnauthorizedException('Usuario o contraseña incorrectos');
    }

    // 2. NUEVO: Bloqueo por estado de la cuenta (Lógica de tu amigo)
    if (user.estado === 'pendiente') {
      throw new UnauthorizedException(
        'Tu cuenta está pendiente de aprobación por administración',
      );
    }

    if (user.estado === 'rechazado') {
      throw new UnauthorizedException(
        // Esto usa el motivo de rechazo si existe, o un mensaje genérico
        (user as any).motivo_rechazo // <-- Nota: ver advertencia abajo
          ? `Solicitud rechazada: ${(user as any).motivo_rechazo}`
          : 'Tu solicitud fue rechazada',
      );
    }

    if (user.estado !== 'activo') {
      throw new UnauthorizedException('Tu cuenta no está activa');
    }

    // 3. Contraseña incorrecta
    if (user.password !== pass) {
      throw new UnauthorizedException('Usuario o contraseña incorrectos');
    }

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
      access_token: this.jwtService.sign(payload, { expiresIn: '15m' }),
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
    };
  }
}
