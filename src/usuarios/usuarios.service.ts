import { Injectable } from '@nestjs/common';
import { PrismaService } from '../core/prisma/prisma.service';
import { ROLES_SUPERVISORES, ESTADOS_USUARIO } from '../core/config';
import { UpdateUsuarioDto } from './dto/update-usuario.dto';
import { registrarAsignacion } from '../horarios/horario-empleado';

import { PerfilGateway } from './usuarios.gateway';

const DEFAULT_AVATAR_URL = '/uploads/images/perfildefault.png';

@Injectable()
export class UsuariosService {
  constructor(
    private prisma: PrismaService,
    private perfilGateway: PerfilGateway,
  ) {}

  async getSupervisores() {
    const users = await this.prisma.usuario.findMany({
      where: {
        estado: ESTADOS_USUARIO.ACTIVO,
        usuario_detalle: {
          rol: { nombre: { in: ROLES_SUPERVISORES } },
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
      id: u.id.toString(),
      nombre:
        `${u.usuario_detalle?.nombres || ''} ${u.usuario_detalle?.apellidos || ''}`.trim() ||
        u.usuario,
      email: u.correo_empresarial || '',
      telefono: u.usuario_contacto?.telefono || '',
      avatar: u.usuario_detalle?.url_foto_perfil || DEFAULT_AVATAR_URL,
    }));
  }

  async getEmpleadosDisponibles() {
    const employees = await this.prisma.usuario.findMany({
      where: {
        estado: ESTADOS_USUARIO.ACTIVO,
        usuario_detalle: {
          rol: { nombre: { notIn: ROLES_SUPERVISORES } },
        },
      },
      include: {
        usuario_detalle: { select: { nombres: true, apellidos: true } },
        usuario_contacto: { select: { telefono: true } },
      },
      take: 100,
    });
    return employees.map((e) => ({
      id: Number(e.id),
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
      id: r.id.toString(),
      nombre: r.nombre,
      descripcion: r.descripcion,
    }));
  }

  async getNacionalidades() {
    const items = await this.prisma.nacionalidad.findMany({
      where: { activo: true },
      select: { id: true, nombre: true },
      orderBy: { nombre: 'asc' },
    });
    return items.map((i) => ({ id: i.id.toString(), nombre: i.nombre }));
  }

  async getDistritos() {
    const items = await this.prisma.distrito.findMany({
      where: { activo: true },
      select: { id: true, nombre: true },
      orderBy: { nombre: 'asc' },
    });
    return items.map((i) => ({ id: i.id.toString(), nombre: i.nombre }));
  }

  async getBancos() {
    const items = await this.prisma.banco.findMany({
      where: { activo: true },
      select: { id: true, nombre: true },
      orderBy: { nombre: 'asc' },
    });
    return items.map((i) => ({ id: i.id.toString(), nombre: i.nombre }));
  }

  async getCiclos() {
    const items = await this.prisma.ciclo.findMany({
      where: { activo: true },
      select: { id: true, nombre: true },
      orderBy: { nombre: 'asc' },
    });
    return items.map((i) => ({ id: i.id.toString(), nombre: i.nombre }));
  }

  async getValeUsuario(id: number) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: BigInt(id) },
      include: {
        usuario_detalle: {
          include: {
            nacionalidad: { select: { nombre: true } },
            distrito: { select: { nombre: true } },
            rol: { select: { nombre: true } },
            campana: { select: { nombre: true } },
            tipo_empleado: { select: { nombre: true } },
            horario: {
              select: { nombre: true, hora_entrada: true, hora_salida: true },
            },
          },
        },
        usuario_contacto: true,
        usuario_identidad: {
          include: { doc_identidad: { select: { nombre: true } } },
        },
        usuario_banco: {
          include: { banco: { select: { nombre: true } } },
        },
        usuario_practicante: {
          include: {
            ciclo: { select: { nombre: true } },
          },
        },
        usuario_hijo: {
          orderBy: { fecha_nacimiento: 'asc' },
        },
      },
    });

    if (!usuario) {
      return null;
    }

    const d = usuario.usuario_detalle;

    return {
      id: usuario.id.toString(),
      usuario: usuario.usuario,
      correo_empresarial: usuario.correo_empresarial,
      estado: usuario.estado,
      ultimo_login: usuario.ultimo_login?.toISOString() ?? null,
      creado_en: usuario.creado_en?.toISOString() ?? '',
      nombres: d?.nombres ?? '',
      apellidos: d?.apellidos ?? '',
      fecha_nacimiento:
        d?.fecha_nacimiento?.toISOString()?.split('T')[0] ?? null,
      direccion: d?.direccion ?? null,
      url_foto_perfil: d?.url_foto_perfil || DEFAULT_AVATAR_URL,
      nacionalidad: d?.nacionalidad?.nombre ?? null,
      distrito: d?.distrito?.nombre ?? null,
      fecha_ingreso: d?.fecha_ingreso?.toISOString()?.split('T')[0] ?? '',
      correo_personal: usuario.usuario_contacto?.correo_personal ?? null,
      telefono: usuario.usuario_contacto?.telefono ?? null,
      whatsapp: usuario.usuario_contacto?.whatsapp ?? null,
      telefono_emergencia:
        usuario.usuario_contacto?.telefono_emergencia ?? null,
      contacto_emergencia:
        usuario.usuario_contacto?.contacto_emergencia ?? null,
      tipo_documento: usuario.usuario_identidad?.doc_identidad?.nombre ?? null,
      numero_documento: usuario.usuario_identidad?.numero_documento ?? null,
      fecha_emision:
        usuario.usuario_identidad?.fecha_emision
          ?.toISOString()
          ?.split('T')[0] ?? null,
      fecha_vencimiento:
        usuario.usuario_identidad?.fecha_vencimiento
          ?.toISOString()
          ?.split('T')[0] ?? null,
      banco: usuario.usuario_banco?.banco?.nombre ?? null,
      numero_cuenta: usuario.usuario_banco?.numero_cuenta ?? null,
      cci: usuario.usuario_banco?.cci ?? null,
      tipo_moneda: usuario.usuario_banco?.tipo_moneda ?? null,
      rol: d?.rol?.nombre ?? '',
      campana: d?.campana?.nombre ?? null,
      tipo_empleado: d?.tipo_empleado?.nombre ?? null,
      horario: d?.horario
        ? `${d.horario.nombre} (${d.horario.hora_entrada?.toISOString()?.substring(11, 16)} - ${d.horario.hora_salida?.toISOString()?.substring(11, 16)})`
        : null,
      practicante: usuario.usuario_practicante
        ? {
            institucion: usuario.usuario_practicante.institucion,
            carrera: usuario.usuario_practicante.carrera,
            ciclo: usuario.usuario_practicante.ciclo?.nombre ?? null,
            fecha_inicio:
              usuario.usuario_practicante.fecha_inicio
                ?.toISOString()
                ?.split('T')[0] ?? '',
            fecha_fin:
              usuario.usuario_practicante.fecha_fin
                ?.toISOString()
                ?.split('T')[0] ?? '',
          }
        : null,
      hijos: usuario.usuario_hijo.map((h) => ({
        id: h.id.toString(),
        nombres: h.nombres,
        apellidos: h.apellidos,
        fecha_nacimiento:
          h.fecha_nacimiento?.toISOString()?.split('T')[0] ?? '',
      })),
    };
  }

  async updateUsuario(id: number, dto: UpdateUsuarioDto, autor?: bigint) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: BigInt(id) },
    });

    if (!usuario) {
      return null;
    }

    const detalleData: any = {};
    const contactoData: any = {};
    const identidadData: any = {};
    const bancoData: any = {};
    const practicanteData: any = {};

    if (dto.nombres !== undefined)
      detalleData.nombres = dto.nombres?.trim().toUpperCase() ?? null;
    if (dto.apellidos !== undefined)
      detalleData.apellidos = dto.apellidos?.trim().toUpperCase() ?? null;
    if (dto.fecha_nacimiento !== undefined)
      detalleData.fecha_nacimiento = dto.fecha_nacimiento
        ? new Date(dto.fecha_nacimiento)
        : null;
    if (dto.direccion !== undefined)
      detalleData.direccion = dto.direccion?.toUpperCase() ?? null;
    if (dto.url_foto_perfil !== undefined)
      detalleData.url_foto_perfil = dto.url_foto_perfil;
    if (dto.id_nacionalidad !== undefined)
      detalleData.id_nacionalidad = dto.id_nacionalidad
        ? BigInt(dto.id_nacionalidad)
        : null;
    if (dto.id_distrito !== undefined)
      detalleData.id_distrito = dto.id_distrito
        ? BigInt(dto.id_distrito)
        : null;
    if (dto.id_tipo_empleado !== undefined)
      detalleData.id_tipo_empleado = dto.id_tipo_empleado
        ? BigInt(dto.id_tipo_empleado)
        : null;
    if (dto.id_campana !== undefined)
      detalleData.id_campana = dto.id_campana ? BigInt(dto.id_campana) : null;
    if (dto.id_horario !== undefined)
      detalleData.id_horario = dto.id_horario ? BigInt(dto.id_horario) : null;

    if (dto.correo_personal !== undefined)
      contactoData.correo_personal = dto.correo_personal;
    if (dto.telefono !== undefined) contactoData.telefono = dto.telefono;
    if (dto.whatsapp !== undefined) contactoData.whatsapp = dto.whatsapp;
    if (dto.telefono_emergencia !== undefined)
      contactoData.telefono_emergencia = dto.telefono_emergencia;
    if (dto.contacto_emergencia !== undefined)
      contactoData.contacto_emergencia = dto.contacto_emergencia;

    if (dto.id_doc_identidad !== undefined)
      identidadData.id_doc_identidad = dto.id_doc_identidad
        ? BigInt(dto.id_doc_identidad)
        : null;
    if (dto.numero_documento !== undefined)
      identidadData.numero_documento = dto.numero_documento;
    if (dto.fecha_emision !== undefined)
      identidadData.fecha_emision = dto.fecha_emision
        ? new Date(dto.fecha_emision)
        : null;
    if (dto.fecha_vencimiento !== undefined)
      identidadData.fecha_vencimiento = dto.fecha_vencimiento
        ? new Date(dto.fecha_vencimiento)
        : null;

    if (dto.id_banco !== undefined)
      bancoData.id_banco = dto.id_banco ? BigInt(dto.id_banco) : null;
    if (dto.numero_cuenta !== undefined)
      bancoData.numero_cuenta = dto.numero_cuenta;
    if (dto.cci !== undefined) bancoData.cci = dto.cci;
    if (dto.tipo_moneda !== undefined) bancoData.tipo_moneda = dto.tipo_moneda;

    if (dto.id_ciclo !== undefined)
      practicanteData.id_ciclo = dto.id_ciclo ? BigInt(dto.id_ciclo) : null;

    await this.prisma.$transaction(async (tx) => {
      if (Object.keys(detalleData).length > 0) {
        detalleData.actualizado_en = new Date();
        await tx.usuario_detalle.upsert({
          where: { id_empleado: BigInt(id) },
          update: detalleData,
          create: {
            id_empleado: BigInt(id),
            nombres: '',
            apellidos: '',
            id_rol: BigInt(3),
            ...detalleData,
          },
        });
      }

      if (dto.id_horario !== undefined) {
        const ahora = new Date();
        const hoy = new Date(
          Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), ahora.getUTCDate()),
        );
        await registrarAsignacion(
          tx,
          BigInt(id),
          dto.id_horario ? BigInt(dto.id_horario) : null,
          hoy,
          autor ?? null,
        );
      }

      if (Object.keys(contactoData).length > 0) {
        contactoData.actualizado_en = new Date();
        await tx.usuario_contacto.upsert({
          where: { id_empleado: BigInt(id) },
          update: contactoData,
          create: { id_empleado: BigInt(id), ...contactoData },
        });
      }

      if (Object.keys(identidadData).length > 0) {
        identidadData.actualizado_en = new Date();
        const docId =
          identidadData.id_doc_identidad ??
          (await tx.doc_identidad.findFirst())?.id;
        if (docId) {
          await tx.usuario_identidad.upsert({
            where: { id_empleado: BigInt(id) },
            update: identidadData,
            create: {
              id_empleado: BigInt(id),
              id_doc_identidad: docId,
              numero_documento: identidadData.numero_documento ?? '',
              ...identidadData,
            },
          });
        }
      }

      if (Object.keys(bancoData).length > 0) {
        bancoData.actualizado_en = new Date();
        const bancoId =
          bancoData.id_banco ?? (await tx.banco.findFirst())?.id;
        if (bancoId) {
          await tx.usuario_banco.upsert({
            where: { id_empleado: BigInt(id) },
            update: bancoData,
            create: {
              id_empleado: BigInt(id),
              id_banco: bancoId,
              numero_cuenta: bancoData.numero_cuenta ?? '',
              tipo_moneda: bancoData.tipo_moneda ?? 'PEN',
              ...bancoData,
            },
          });
        }
      }

      if (Object.keys(practicanteData).length > 0) {
        practicanteData.actualizado_en = new Date();
        await tx.usuario_practicante.update({
          where: { id_empleado: BigInt(id) },
          data: practicanteData,
        });
      }
    });

    const updatedUser = await this.getValeUsuario(id);
    if (updatedUser) {
      this.perfilGateway.notificarCambioPerfil('FOTO_UPDATE', {
        id: id.toString(),
        url_foto_perfil: updatedUser.url_foto_perfil,
        nombres: updatedUser.nombres,
        apellidos: updatedUser.apellidos,
      });
    }
    return updatedUser;
  }

  async getAllEmpleadosParaReportes() {
    const employees = await this.prisma.usuario.findMany({
      where: {
        estado: { in: [ESTADOS_USUARIO.ACTIVO, ESTADOS_USUARIO.INACTIVO] },
      },
      select: {
        id: true,
        usuario: true,
        estado: true,
        ultimo_login: true,
        creado_en: true,
        permiso_chat_admin: true,
        es_admin_chat: true,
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
      orderBy: {
        usuario_detalle: { nombres: 'asc' },
      },
    });

    return employees.map((e) => ({
      id: Number(e.id),
      codigo: e.usuario,
      nombres: e.usuario_detalle?.nombres || '',
      apellidos: e.usuario_detalle?.apellidos || '',
      nombre:
        `${e.usuario_detalle?.nombres || ''} ${e.usuario_detalle?.apellidos || ''}`
          .trim()
          .toUpperCase(),
      url_foto_perfil: e.usuario_detalle?.url_foto_perfil || DEFAULT_AVATAR_URL,
      rol: e.usuario_detalle?.rol?.nombre || '',
      tipo_empleado: e.usuario_detalle?.tipo_empleado?.nombre || '',
      puesto: '',
      campania: '',
      estado: e.estado || 'activo',
      productividad: 0,
      ultimo_login: e.ultimo_login?.toISOString() || null,
      fechaRegistro: e.creado_en?.toISOString() || '',
      permiso_chat_admin: e.permiso_chat_admin || false,
      es_admin_chat: e.es_admin_chat || false,
    }));
  }
}
