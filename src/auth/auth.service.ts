/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-call */

// src/auth/auth.service.ts
import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from './interfaces/jwt-payload.interface';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
  ) {}

  async validateUser(
    usuario: string,
    pass: string,
  ): Promise<JwtPayload | null> {
    const user = await this.prisma.usuario.findUnique({
      where: { usuario },
      include: {
        usuario_detalle: {
          select: {
            id_empleado: true,
            rol: { select: { nombre: true } },
          },
        },
      },
    });

    if (!user || user.estado !== 'activo' || user.password !== pass) {
      return null;
    }

    return {
      id: Number(user.id),
      usuario: String(user.usuario),
      rol: String(user.usuario_detalle?.rol?.nombre || 'empleado'),
      id_empleado: Number(user.usuario_detalle?.id_empleado || 0),
    };
  }

  login(user: JwtPayload) {
    const payload: JwtPayload = {
      id: user.id,
      usuario: user.usuario,
      rol: user.rol,
      id_empleado: user.id_empleado,
    };

    return {
      access_token: this.jwtService.sign(payload, { expiresIn: '15m' }),
    };
  }
}
