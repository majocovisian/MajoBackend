import { guardarNotificacion } from '../core/common/notificaciones';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../core/prisma/prisma.service';
import { TareasGateway } from './tareas.gateway';
import { CrearTareaDto } from './dto/crear-tarea.dto';
import { EditarTareaDto } from './dto/editar-tarea.dto';
import { EntregarTareaDto } from './dto/actualizar-tarea.dto';
import { Cron, CronExpression } from '@nestjs/schedule';
import { existsSync, unlinkSync } from 'fs';
import { join } from 'path';

const ESTADO_LABEL: Record<string, string> = {
  pendiente: 'Pendiente',
  en_progreso: 'En Progreso',
  en_revision: 'En Revisión',
  completada: 'Completada',
  devuelta: 'Devuelta',
  cancelada: 'Cancelada',
};

const HORAS_REHABILITACION = 24;

const ESTADO_POR_ACCION: Record<string, { estado: string }> = {
  creada: { estado: 'pendiente' },
  iniciada: { estado: 'en_progreso' },
  enviada: { estado: 'en_revision' },
  devuelta: { estado: 'devuelta' },
};

const PRIORIDAD_LABEL: Record<string, string> = {
  baja: 'Baja',
  media: 'Media',
  alta: 'Alta',
  critica: 'Crítica',
};

const ACTIVIDAD_MENSAJE: Record<string, string> = {
  creada: 'Tarea creada y asignada',
  iniciada: 'Tarea iniciada por el responsable',
  enviada: 'Tarea entregada para revisión',
  aprobada: 'Tarea aprobada',
  devuelta: 'Tarea devuelta con observaciones',
  cancelada: 'Tarea cancelada',
  rehabilitada: 'Tarea rehabilitada',
  editada: 'Datos de la tarea actualizados',
};

@Injectable()
export class TareasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tareasGateway: TareasGateway,
  ) { }

  private serializar<T>(data: T): T {
    return JSON.parse(
      JSON.stringify(data, (_, value) =>
        typeof value === 'bigint' ? value.toString() : value,
      ),
    );
  }

  private async idsEmpleadosAsignables(
    supervisorId: bigint,
  ): Promise<bigint[]> {
    const equiposPropios = await this.prisma.equipo.findMany({
      where: { supervisor_id: supervisorId },
      select: { id: true },
    });
    const propiosIds = equiposPropios.map((e) => e.id);
    if (!propiosIds.length) return [];

    const enlacesPropios = await this.prisma.grupo_fusionado_equipo.findMany({
      where: { id_equipo: { in: propiosIds } },
      select: { id_grupo: true },
    });
    const gruposIds = [...new Set(enlacesPropios.map((e) => e.id_grupo))];

    if (!gruposIds.length) {
      const propios = await this.prisma.equipo_miembro.findMany({
        where: { id_equipo: { in: propiosIds } },
        select: { id_empleado: true },
      });
      return [...new Set(propios.map((m) => m.id_empleado))];
    }

    const enlaces = await this.prisma.grupo_fusionado_equipo.findMany({
      where: { id_grupo: { in: gruposIds } },
      select: { id_equipo: true },
    });
    const todosLosEquipos = [
      ...new Set([...propiosIds, ...enlaces.map((e) => e.id_equipo)]),
    ];
    const miembros = await this.prisma.equipo_miembro.findMany({
      where: { id_equipo: { in: todosLosEquipos } },
      select: { id_empleado: true },
    });
    return [...new Set(miembros.map((m) => m.id_empleado))];
  }

  private parseBigIntId(id: string | number): bigint {
    const valor = String(id ?? '').trim();
    if (!valor) throw new BadRequestException('ID no válido');
    try {
      return BigInt(valor);
    } catch {
      throw new BadRequestException(`ID no válido: ${id}`);
    }
  }

  private normalizarRol(nombre?: string | null): string {
    const r = (nombre ?? '').toLowerCase();
    if (r.includes('admin')) return 'admin';
    if (r.includes('super') || r.includes('jefe')) return 'supervisor';
    if (r.includes('practic')) return 'practicante';
    return 'empleado';
  }

  private normalizarPrioridad(p?: string | null): string {
    const base = (p ?? 'media')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    return ['baja', 'media', 'alta', 'critica'].includes(base) ? base : 'media';
  }

  private formatearFecha(d?: Date | string | null): string {
    if (!d) return 'Sin fecha';
    const fecha = new Date(d);
    if (isNaN(fecha.getTime())) return 'Sin fecha';
    return fecha.toLocaleDateString('es-PE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }

  private formatearPeso(bytes?: bigint | number | null): string {
    const b = Number(bytes ?? 0);
    if (b <= 0) return '—';
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${(b / 1024 / 1024).toFixed(1)} MB`;
  }

  private readonly includeTarea = {
    usuario_tarea_id_creadorTousuario: {
      include: { usuario_detalle: { include: { rol: true, campana: true } } },
    },
    usuario_tarea_id_empleadoTousuario: {
      include: { usuario_detalle: { include: { rol: true, campana: true } } },
    },
    tarea_categoria: true,
    tarea_evidencia: { orderBy: { creado_en: 'desc' as const } },
    tarea_comentario: {
      orderBy: { creado_en: 'desc' as const },
      include: {
        usuario: { include: { usuario_detalle: { include: { rol: true } } } },
      },
    },
    tarea_historial: {
      orderBy: { creado_en: 'desc' as const },
      include: {
        usuario: { include: { usuario_detalle: { include: { rol: true } } } },
      },
    },
  };

  private mapearPersona(u: any) {
    if (!u) {
      return {
        id: '0',
        nombre: 'Sin asignar',
        rol: 'empleado',
        departamento: 'General',
        email: '',
        urlFotoPerfil: null,
      };
    }
    const d = u.usuario_detalle;
    return {
      id: u.id.toString(),
      nombre: d ? `${d.nombres} ${d.apellidos}`.trim() : 'Sin nombre',
      rol: this.normalizarRol(d?.rol?.nombre),
      departamento: d?.campana?.nombre ?? 'General',
      email: u.correo_empresarial ?? '',
      urlFotoPerfil: d?.url_foto_perfil ?? null,
    };
  }

  private mapearTarea(t: any) {
    const comentarios = t.tarea_comentario ?? [];
    const historial = t.tarea_historial ?? [];
    const comentarioEntrega = comentarios.find(
      (c: any) => String(c.id_empleado) === String(t.id_empleado),
    )?.comentario;
    const comentarioRevision = comentarios.find(
      (c: any) => String(c.id_empleado) === String(t.id_creador),
    )?.comentario;
    const enviada = historial.find((h: any) => h.accion === 'enviada');
    const aprobada = historial.find((h: any) => h.accion === 'aprobada');
    const cancelada =
      t.estado === 'cancelada'
        ? historial.find((h: any) => h.accion === 'cancelada')
        : undefined;

    return {
      id: t.id.toString(),
      titulo: t.titulo,
      descripcion: t.descripcion ?? '',
      categoria: t.tarea_categoria?.nombre ?? undefined,
      prioridad: PRIORIDAD_LABEL[t.prioridad] ?? 'Media',
      estado: ESTADO_LABEL[t.estado] ?? 'Pendiente',
      progreso: t.progreso ?? 0,
      idCreador: Number(t.id_creador),
      idEmpleado: Number(t.id_empleado),
      asignadoA: this.mapearPersona(t.usuario_tarea_id_empleadoTousuario),
      asignadoPor: this.mapearPersona(t.usuario_tarea_id_creadorTousuario),
      supervisor: this.mapearPersona(t.usuario_tarea_id_creadorTousuario),
      fechaCreacion: this.formatearFecha(t.creado_en),
      fechaVencimiento: t.fecha_vencimiento
        ? this.formatearFecha(t.fecha_vencimiento)
        : 'Sin vencimiento',
      canceladaEn: cancelada?.creado_en
        ? new Date(cancelada.creado_en).toISOString()
        : undefined,
      eliminacionEn: cancelada?.creado_en
        ? new Date(
            new Date(cancelada.creado_en).getTime() +
              HORAS_REHABILITACION * 3600 * 1000,
          ).toISOString()
        : undefined,
      entregadoEn: enviada ? this.formatearFecha(enviada.creado_en) : undefined,
      aprobadoEn: aprobada
        ? this.formatearFecha(aprobada.creado_en)
        : undefined,
      etiquetas: [
        PRIORIDAD_LABEL[t.prioridad] ?? 'Media',
        t.tarea_categoria?.nombre,
      ].filter(Boolean),
      entregableEsperado: t.entregable_esperado ?? 'Sin entregable definido',
      comentarioEntrega,
      comentarioRevision,
      evidencias: (t.tarea_evidencia ?? []).map((e: any) => ({
        id: e.id.toString(),
        nombre: e.nombre,
        tipo: e.tipo,
        peso: this.formatearPeso(e.peso),
        url: e.ruta,
        subidoEn: this.formatearFecha(e.creado_en),
      })),
      actividad: historial.map((h: any) => ({
        id: h.id.toString(),
        autor: h.usuario?.usuario_detalle
          ? `${h.usuario.usuario_detalle.nombres} ${h.usuario.usuario_detalle.apellidos}`.trim()
          : 'Sistema',
        rol: this.normalizarRol(h.usuario?.usuario_detalle?.rol?.nombre),
        tipo: h.accion,
        mensaje: h.comentario || ACTIVIDAD_MENSAJE[h.accion] || h.accion,
        fecha: this.formatearFecha(h.creado_en),
      })),
    };
  }

  async findPersonas(role: string, userId?: string) {
    const rol = this.normalizarRol(role);
    const include = {
      usuario: { select: { correo_empresarial: true, estado: true } },
      rol: { select: { nombre: true } },
      campana: { select: { nombre: true } },
      tipo_empleado: { select: { nombre: true } },
    };
    const mapear = (p: any) => ({
      id: p.id_empleado.toString(),
      nombre: `${p.nombres} ${p.apellidos}`.trim() || 'Sin nombre',
      rol: this.normalizarRol(p.rol?.nombre),
      departamento: p.campana?.nombre ?? 'General',
      tipoEmpleado: p.tipo_empleado?.nombre ?? null,
      email: p.usuario?.correo_empresarial ?? '',
      urlFotoPerfil: p.url_foto_perfil ?? null,
    });

    if (rol === 'admin') {
      const perfiles = await this.prisma.usuario_detalle.findMany({
        where: { usuario: { estado: 'activo' } },
        include,
        orderBy: { nombres: 'asc' },
      });
      return this.serializar(perfiles.map(mapear));
    }

    if (rol === 'supervisor' && userId) {
      const supervisorId = this.parseBigIntId(userId);
      const ids = await this.idsEmpleadosAsignables(supervisorId);
      const miembros = ids.length
        ? await this.prisma.usuario_detalle.findMany({
          where: { id_empleado: { in: ids } },
          include,
        })
        : [];
      const propio = await this.prisma.usuario_detalle.findUnique({
        where: { id_empleado: supervisorId },
        include,
      });
      const lista = propio
        ? [mapear(propio), ...miembros.map(mapear)]
        : miembros.map(mapear);
      return this.serializar(lista);
    }

    if (userId) {
      const propio = await this.prisma.usuario_detalle.findUnique({
        where: { id_empleado: this.parseBigIntId(userId) },
        include,
      });
      return propio ? this.serializar([mapear(propio)]) : [];
    }
    return [];
  }

  async findAll(role: string, userId?: string) {
    const rol = this.normalizarRol(role);
    const inicioHoy = new Date();
    inicioHoy.setHours(0, 0, 0, 0);
    const where: any = {
      NOT: {
        estado: 'completada',
        tarea_historial: {
          some: { accion: 'aprobada', creado_en: { lt: inicioHoy } },
        },
      },
    };

    if (rol === 'supervisor' && userId) {
      const supervisorId = this.parseBigIntId(userId);
      where.OR = [{ id_creador: supervisorId }, { id_empleado: supervisorId }];
    } else if ((rol === 'empleado' || rol === 'practicante') && userId) {
      where.id_empleado = this.parseBigIntId(userId);
    }

    const tareas = await this.prisma.tarea.findMany({
      where,
      orderBy: { creado_en: 'desc' },
      include: this.includeTarea,
    });
    return this.serializar(tareas.map((t) => this.mapearTarea(t)));
  }

  async crear(dto: CrearTareaDto) {
    if (!dto.asignadosIds?.length) {
      throw new BadRequestException('Selecciona al menos un asignado');
    }

    const creadorId = this.parseBigIntId(dto.creadorId as string);
    const creador = await this.prisma.usuario_detalle.findUnique({
      where: { id_empleado: creadorId },
      include: { rol: true },
    });
    if (!creador) throw new NotFoundException('Creador no encontrado');

    const rolCreador = this.normalizarRol(creador.rol?.nombre);
    if (rolCreador === 'empleado' || rolCreador === 'practicante') {
      throw new BadRequestException('Tu rol no puede crear tareas');
    }

    if (rolCreador === 'supervisor') {
      const permitidos = new Set(
        (await this.idsEmpleadosAsignables(creadorId)).map((i) => i.toString()),
      );
      const invalido = dto.asignadosIds.find(
        (id) => !permitidos.has(String(id)),
      );
      if (invalido !== undefined) {
        throw new BadRequestException(
          `No puedes asignar tareas al empleado ${invalido}: no pertenece a tu equipo`,
        );
      }
    }

    let idCategoria: bigint | null = null;
    if (dto.categoria) {
      const cat = await this.prisma.tarea_categoria.upsert({
        where: { nombre: dto.categoria },
        update: {},
        create: { nombre: dto.categoria },
      });
      idCategoria = cat.id;
    }

    const creadas = await this.prisma.$transaction(
      dto.asignadosIds.map((idEmpleado) =>
        this.prisma.tarea.create({
          data: {
            titulo: dto.titulo,
            descripcion: dto.descripcion ?? null,
            entregable_esperado: (dto as any).entregableEsperado ?? null,
            id_creador: creadorId,
            id_empleado: this.parseBigIntId(idEmpleado),
            id_categoria: idCategoria,
            prioridad: this.normalizarPrioridad(dto.prioridad),
            fecha_vencimiento: dto.fechaVencimiento
              ? new Date(dto.fechaVencimiento)
              : null,
            estado: 'pendiente',
            progreso: 0,
            tarea_historial: {
              create: {
                id_empleado: creadorId,
                accion: 'creada',
                comentario: 'Tarea creada y asignada',
              },
            },
          },
          include: this.includeTarea,
        }),
      ),
    );
    const mapeadas = this.serializar(creadas.map((t) => this.mapearTarea(t)));
    for (const t of mapeadas) {
      this.tareasGateway.notificarCambio('INSERT', t);
      await guardarNotificacion(this.prisma, [t.idEmpleado], {
        titulo: 'TAREA ASIGNADA',
        descripcion: `${t.asignadoPor.nombre} te asignó "${t.titulo}".`,
        href: '/tareas',
      });
      this.tareasGateway.notificarNotificacion('asignada', t, t.idEmpleado);
    }
    return mapeadas;
  }

  async editar(
    id: string,
    dto: EditarTareaDto,
    actorId: string,
    rolRaw: string,
  ) {
    const tareaId = this.parseBigIntId(id);
    const actor = this.parseBigIntId(actorId);
    const existente = await this.prisma.tarea.findUnique({
      where: { id: tareaId },
    });
    if (!existente) throw new NotFoundException(`Tarea ${id} no encontrada`);

    const rol = this.normalizarRol(rolRaw);
    if (rol !== 'admin' && existente.id_creador !== actor) {
      throw new ForbiddenException(
        'Solo el creador de la tarea o un administrador puede editarla',
      );
    }

    let idCategoria = existente.id_categoria;
    if (dto.categoria !== undefined) {
      if (!dto.categoria) {
        idCategoria = null;
      } else {
        const cat = await this.prisma.tarea_categoria.upsert({
          where: { nombre: dto.categoria },
          update: {},
          create: { nombre: dto.categoria },
        });
        idCategoria = cat.id;
      }
    }

    const data: any = { id_categoria: idCategoria };
    if (dto.titulo !== undefined) data.titulo = dto.titulo.trim();
    if (dto.descripcion !== undefined)
      data.descripcion = dto.descripcion?.trim() || null;
    if (dto.entregableEsperado !== undefined)
      data.entregable_esperado = dto.entregableEsperado?.trim() || null;
    if (dto.prioridad !== undefined)
      data.prioridad = this.normalizarPrioridad(dto.prioridad);
    if (dto.fechaVencimiento !== undefined)
      data.fecha_vencimiento = dto.fechaVencimiento
        ? new Date(dto.fechaVencimiento)
        : null;
    if (dto.estado !== undefined) data.estado = dto.estado;
    if (dto.progreso !== undefined) data.progreso = dto.progreso;

    await this.prisma.tarea.update({ where: { id: tareaId }, data });

    try {
      await this.prisma.tarea_historial.create({
        data: {
          id_tarea: tareaId,
          id_empleado: actor,
          accion: 'editada',
          comentario: 'Datos de la tarea actualizados',
        },
      });
    } catch (e) {
      console.error('No se registró historial de edición:', e);
    }

    const completa = await this.prisma.tarea.findUnique({
      where: { id: tareaId },
      include: this.includeTarea,
    });
    if (!completa) throw new NotFoundException(`Tarea ${id} no encontrada`);
    const tarea = this.serializar(this.mapearTarea(completa));
    this.tareasGateway.notificarCambio('UPDATE', tarea);
    return tarea;
  }

  private async transicionarSegura(
    id: string,
    accion: string,
    data: any,
    opts?: {
      comentario?: string;
      evidencia?: { nombre: string; ruta: string; peso: number };
      actorEsEmpleado?: boolean;
    },
  ) {
    const tareaId = this.parseBigIntId(id);
    const existente = await this.prisma.tarea.findUnique({
      where: { id: tareaId },
    });
    if (!existente) throw new NotFoundException(`Tarea ${id} no encontrada`);

    await this.prisma.tarea.update({ where: { id: tareaId }, data });

    try {
      const actor = opts?.actorEsEmpleado
        ? existente.id_empleado
        : existente.id_creador;
      if (opts?.comentario) {
        await this.prisma.tarea_comentario.create({
          data: {
            id_tarea: tareaId,
            id_empleado: actor,
            comentario: opts.comentario,
          },
        });
      }
      if (opts?.evidencia) {
        await this.prisma.tarea_evidencia.create({
          data: {
            id_tarea: tareaId,
            nombre: opts.evidencia.nombre,
            tipo: 'archivo',
            peso: BigInt(opts.evidencia.peso ?? 0),
            ruta: opts.evidencia.ruta,
          },
        });
      }
      await this.prisma.tarea_historial.create({
        data: {
          id_tarea: tareaId,
          id_empleado: actor,
          accion,
          comentario: opts?.comentario ?? null,
        },
      });
    } catch (e) {
      console.error('No se registró historial/comentario/evidencia:', e);
    }

    const completa = await this.prisma.tarea.findUnique({
      where: { id: tareaId },
      include: this.includeTarea,
    });
    if (!completa) throw new NotFoundException(`Tarea ${id} no encontrada`);
    const tarea = this.serializar(this.mapearTarea(completa));
    this.tareasGateway.notificarCambio('UPDATE', tarea);
    const tipo =
      accion === 'iniciada'
        ? 'iniciada'
        : accion === 'enviada'
          ? 'entregada'
          : accion === 'aprobada'
            ? 'aprobada'
            : accion === 'devuelta'
              ? 'rechazada'
              : null;
    const destinatarioId =
      tipo === 'iniciada' || tipo === 'entregada'
        ? tarea.idCreador
        : tipo
          ? tarea.idEmpleado
          : null;
    if (tipo && destinatarioId != null) {
      const aviso = {
        iniciada: ['TAREA INICIADA', `${tarea.asignadoA.nombre} inició "${tarea.titulo}".`],
        entregada: ['TAREA ENTREGADA', `${tarea.asignadoA.nombre} entregó "${tarea.titulo}" para revisión.`],
        aprobada: ['TAREA APROBADA', `${tarea.asignadoPor.nombre} aprobó "${tarea.titulo}".`],
        rechazada: ['TAREA RECHAZADA', `${tarea.asignadoPor.nombre} rechazó "${tarea.titulo}" y dejó observaciones.`],
      }[tipo];
      await guardarNotificacion(this.prisma, [destinatarioId], {
        titulo: aviso[0],
        descripcion: aviso[1],
        href: '/tareas',
      });
      this.tareasGateway.notificarNotificacion(tipo, tarea, destinatarioId);
    }
    return tarea;
  }

  async iniciar(id: string) {
    return this.transicionarSegura(id, 'iniciada', {
      estado: 'en_progreso',
      progreso: 25,
    });
  }

  async entregar(
    id: string,
    dto: EntregarTareaDto,
    evidencia?: { nombre: string; ruta: string; peso: number },
  ) {
    return this.transicionarSegura(
      id,
      'enviada',
      { estado: 'en_revision', progreso: 90 },
      { comentario: dto.comentario, evidencia, actorEsEmpleado: true },
    );
  }

  async aprobar(id: string, comentario?: string) {
    const texto = (comentario ?? '').trim();
    return this.transicionarSegura(
      id,
      'aprobada',
      { estado: 'completada', progreso: 100 },
      { comentario: texto || undefined },
    );
  }

  async devolver(id: string, comentario?: string) {
    const texto = (comentario ?? '').trim();
    if (!texto) {
      throw new BadRequestException(
        'Escribe una observación para devolver la tarea.',
      );
    }
    await this.limpiarEvidencias(this.parseBigIntId(id));
    return this.transicionarSegura(
      id,
      'devuelta',
      { estado: 'devuelta', progreso: 50 },
      { comentario: texto },
    );
  }

  async cancelar(id: string) {
    return this.transicionarSegura(id, 'cancelada', {
      estado: 'cancelada',
    });
  }

  async rehabilitar(id: string) {
    const tareaId = this.parseBigIntId(id);
    const existente = await this.prisma.tarea.findUnique({
      where: { id: tareaId },
      include: { tarea_historial: { orderBy: { creado_en: 'desc' } } },
    });
    if (!existente) throw new NotFoundException(`Tarea ${id} no encontrada`);
    if (existente.estado !== 'cancelada') {
      throw new BadRequestException('Solo se pueden rehabilitar tareas canceladas.');
    }
    const previa = existente.tarea_historial.find(
      (h) => h.accion in ESTADO_POR_ACCION,
    );
    const estado = ESTADO_POR_ACCION[previa?.accion ?? 'creada'].estado;
    return this.transicionarSegura(id, 'rehabilitada', { estado });
  }

  @Cron(CronExpression.EVERY_10_MINUTES)
  async eliminarCanceladasVencidas() {
    try {
      const limite = new Date(Date.now() - HORAS_REHABILITACION * 3600 * 1000);
      const canceladas = await this.prisma.tarea.findMany({
        where: { estado: 'cancelada' },
        select: {
          id: true,
          tarea_historial: {
            where: { accion: 'cancelada' },
            orderBy: { creado_en: 'desc' },
            take: 1,
            select: { creado_en: true },
          },
        },
      });
      for (const t of canceladas) {
        const canceladaEn = t.tarea_historial[0]?.creado_en;
        if (!canceladaEn || canceladaEn > limite) continue;
        await this.limpiarEvidencias(t.id);
        await this.eliminar(t.id.toString());
      }
    } catch (e) {
      console.error('Error eliminando tareas canceladas vencidas:', e);
    }
  }

  async eliminar(id: string) {
    const tareaId = this.parseBigIntId(id);
    try {
      const existente = await this.prisma.tarea.findUnique({
        where: { id: tareaId },
      });
      if (!existente) {
        throw new NotFoundException(`Tarea ${id} no encontrada`);
      }
      await this.prisma.$transaction(async (tx) => {
        await tx.tarea_comentario.deleteMany({ where: { id_tarea: tareaId } });
        await tx.tarea_evidencia.deleteMany({ where: { id_tarea: tareaId } });
        await tx.tarea_historial.deleteMany({ where: { id_tarea: tareaId } });
        await tx.tarea.delete({ where: { id: tareaId } });
      });
      this.tareasGateway.notificarCambio('DELETE', {
        id,
        idCreador: Number(existente.id_creador),
        idEmpleado: Number(existente.id_empleado),
      });
      return { success: true, id };
    } catch (error: any) {
      if (error?.code === 'P2025') {
        throw new NotFoundException(`Tarea ${id} no encontrada`);
      }
      throw error;
    }
  }

  private async limpiarEvidencias(tareaId: bigint) {
    const evidencias = await this.prisma.tarea_evidencia.findMany({
      where: { id_tarea: tareaId },
    });
    for (const ev of evidencias) {
      try {
        if (ev.ruta) {
          const relativa = ev.ruta.replace(/^\/uploads\/?/, '');
          const absoluta = join(process.cwd(), 'uploads', relativa);
          if (existsSync(absoluta)) unlinkSync(absoluta);
        }
      } catch (e) {
        console.error('No se pudo borrar el archivo físico:', e);
      }
    }
    if (evidencias.length > 0) {
      await this.prisma.tarea_evidencia.deleteMany({
        where: { id_tarea: tareaId },
      });
    }
  }
}