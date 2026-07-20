// src/usuarios/usuarios.service.ts
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ROLES_SUPERVISORES, ESTADOS_USUARIO } from '../config';

@Injectable()
export class UsuariosService {
  constructor(private prisma: PrismaService) {}

  async getSupervisores() {
    const users = await this.prisma.usuario.findMany({
      where: {
        estado: ESTADOS_USUARIO.ACTIVO,
        usuario_detalle: {
          rol: { nombre: { in: ROLES_SUPERVISORES } }, // ✅ MINÚSCULAS
        },
      },
      include: {
        usuario_detalle: {
          select: { nombres: true, apellidos: true, url_foto_perfil: true },
        },
        usuario_contacto: { select: { telefono: true } },
      },
    });

    return users.map((u) => ({
      id: u.id.toString(), // ✅ BIGINT A STRING
      nombre:
        `${u.usuario_detalle?.nombres || ''} ${u.usuario_detalle?.apellidos || ''}`.trim() ||
        u.usuario,
      email: u.correo_empresarial || '',
      telefono: u.usuario_contacto?.telefono || '',
      avatar: u.usuario_detalle?.url_foto_perfil || '',
    }));
  }

  async getEmpleadosDisponibles() {
    const employees = await this.prisma.usuario.findMany({
      where: {
        estado: ESTADOS_USUARIO.ACTIVO,
        usuario_detalle: {
          rol: { nombre: { notIn: ROLES_SUPERVISORES } }, // ✅ MINÚSCULAS
        },
      },
      include: {
        usuario_detalle: { select: { nombres: true, apellidos: true } },
        usuario_contacto: { select: { telefono: true } },
      },
      take: 100,
    });

    return employees.map((e) => ({
      id: Number(e.id), // ✅ BIGINT A NUMBER
      codigo: e.usuario,
      nombre:
        `${e.usuario_detalle?.nombres || ''} ${e.usuario_detalle?.apellidos || ''}`.trim(),
      puesto: '',
      campania: '',
      estado: 'Activo',
      productividad: 0,
      fechaRegistro: e.creado_en?.toISOString() || '',
    }));
  }

  async getRoles() {
    const roles = await this.prisma.rol.findMany({
      select: { id: true, nombre: true, descripcion: true },
      orderBy: { nombre: 'asc' },
    });

    return roles.map((r) => ({
      id: r.id.toString(), // ✅ BIGINT A STRING
      nombre: r.nombre,
      descripcion: r.descripcion,
    }));
  }
}
