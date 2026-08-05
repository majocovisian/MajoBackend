// src/equipos/equipos.service.ts
import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateEquipoDto } from './dto/create-equipo.dto';
import { UpdateEquipoDto } from './dto/update-equipo.dto';
import { FusionarEquiposDto } from './dto/fusionar-equipos.dto';

@Injectable()
export class EquiposService {
  constructor(private prisma: PrismaService) {}

  // ─── EQUIPOS ──────────────────────────────────────────────

  async findAll() {
    const equipos = await this.prisma.equipo.findMany({
      include: {
        campana: true,
        supervisor: {
          include: { usuario_detalle: true },
        },
      },
      orderBy: { creado_en: 'desc' },
    });

    return Promise.all(
      equipos.map(async (eq) => {
        const miembros = await this.getMiembrosByEquipo(eq.id);
        const asistencia = await this.calcAsistencia(miembros.map((m) => m.id));

        return {
          id: eq.id.toString(),
          nombre: eq.nombre,
          codigo: this.generateCodigo(eq.nombre),
          campania: eq.campana?.nombre || 'Sin Campaña',
          estado: this.mapEstado(eq.estado),
          supervisor: this.buildSupervisor(eq.supervisor),
          objetivo: eq.objetivo || '',
          descripcion: '',
          turno: '',
          ubicacion: '',
          fechaCreacion: eq.creado_en?.toISOString().split('T')[0] || '',
          productividad: 0,
          asistencia,
          miembros,
        };
      }),
    );
  }

  async findOne(id: string) {
    const eq = await this.prisma.equipo.findUnique({
      where: { id: BigInt(id) },
      include: {
        campana: true,
        supervisor: {
          include: { usuario_detalle: true },
        },
      },
    });

    if (!eq) throw new NotFoundException('Equipo no encontrado');

    const miembros = await this.getMiembrosByEquipo(eq.id);
    const asistencia = await this.calcAsistencia(miembros.map((m) => m.id));

    return {
      id: eq.id.toString(),
      nombre: eq.nombre,
      codigo: this.generateCodigo(eq.nombre),
      campania: eq.campana?.nombre || 'Sin Campaña',
      estado: this.mapEstado(eq.estado),
      supervisor: this.buildSupervisor(eq.supervisor),
      objetivo: eq.objetivo || '',
      descripcion: '',
      turno: '',
      ubicacion: '',
      fechaCreacion: eq.creado_en?.toISOString().split('T')[0] || '',
      productividad: 0,
      asistencia,
      miembros,
    };
  }

  async create(data: CreateEquipoDto) {
    const campana = await this.prisma.campana.findUnique({
      where: { nombre: data.campania },
    });

    if (!campana) {
      throw new NotFoundException(`Campaña '${data.campania}' no encontrada`);
    }

    const nuevo = await this.prisma.$transaction(async (tx) => {
      const equipo = await tx.equipo.create({
        data: {
          nombre: data.nombre.toUpperCase(),
          id_campana: campana.id,
          objetivo: data.objetivo || null,
          estado:
            data.estado?.toLowerCase() === 'activo' ? 'activo' : 'inactivo',
          supervisor_id: data.supervisorId ? BigInt(data.supervisorId) : null,
        },
        include: {
          campana: true,
          supervisor: { include: { usuario_detalle: true } },
        },
      });

      if (data.miembroIds?.length) {
        await tx.equipo_miembro.createMany({
          data: data.miembroIds.map((empId) => ({
            id_equipo: equipo.id,
            id_empleado: BigInt(empId),
          })),
          skipDuplicates: true,
        });
      }

      return equipo;
    });

    const miembros = await this.getMiembrosByEquipo(nuevo.id);

    return {
      id: nuevo.id.toString(),
      nombre: nuevo.nombre,
      codigo: this.generateCodigo(nuevo.nombre),
      campania: nuevo.campana?.nombre || '',
      estado: this.mapEstado(nuevo.estado),
      supervisor: this.buildSupervisor(nuevo.supervisor),
      objetivo: nuevo.objetivo || '',
      descripcion: '',
      turno: data.turno || '',
      ubicacion: data.ubicacion || '',
      fechaCreacion: nuevo.creado_en?.toISOString().split('T')[0] || '',
      productividad: 0,
      asistencia: 0,
      miembros,
    };
  }

  async update(id: string, data: UpdateEquipoDto) {
    const equipo = await this.prisma.equipo.findUnique({
      where: { id: BigInt(id) },
    });
    if (!equipo) throw new NotFoundException('Equipo no encontrado');

    const updateData: any = {};
    if (data.nombre) updateData.nombre = data.nombre.toUpperCase();
    if (data.objetivo !== undefined)
      updateData.objetivo = data.objetivo || null;

    if (data.estado) {
      updateData.estado =
        data.estado === 'Activo'
          ? 'activo'
          : data.estado === 'En Pausa'
            ? 'inactivo'
            : 'fusionado';
    }

    if (data.campania) {
      const campana = await this.prisma.campana.findUnique({
        where: { nombre: data.campania },
      });
      if (!campana)
        throw new NotFoundException(`Campaña '${data.campania}' no encontrada`);
      updateData.id_campana = campana.id;
    }

    if (data.supervisorId !== undefined) {
      updateData.supervisor_id = data.supervisorId
        ? BigInt(data.supervisorId)
        : null;
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.equipo.update({
        where: { id: BigInt(id) },
        data: updateData,
      });

      if (data.miembroIds !== undefined) {
        await tx.equipo_miembro.deleteMany({
          where: { id_equipo: BigInt(id) },
        });

        if (data.miembroIds.length > 0) {
          await tx.equipo_miembro.createMany({
            data: data.miembroIds.map((empId) => ({
              id_equipo: BigInt(id),
              id_empleado: BigInt(empId),
            })),
            skipDuplicates: true,
          });
        }
      }
    });

    const actualizado = await this.prisma.equipo.findUnique({
      where: { id: BigInt(id) },
      include: {
        campana: true,
        supervisor: { include: { usuario_detalle: true } },
      },
    });

    const miembros = await this.getMiembrosByEquipo(BigInt(id));

    return {
      id: actualizado!.id.toString(),
      nombre: actualizado!.nombre,
      codigo: this.generateCodigo(actualizado!.nombre),
      campania: actualizado!.campana?.nombre || '',
      estado: this.mapEstado(actualizado!.estado),
      supervisor: this.buildSupervisor(actualizado!.supervisor),
      objetivo: actualizado!.objetivo || '',
      descripcion: '',
      turno: data.turno || '',
      ubicacion: data.ubicacion || '',
      fechaCreacion: actualizado!.creado_en?.toISOString().split('T')[0] || '',
      productividad: 0,
      asistencia: 0,
      miembros,
    };
  }

  async remove(id: string) {
    const equipo = await this.prisma.equipo.findUnique({
      where: { id: BigInt(id) },
    });
    if (!equipo) throw new NotFoundException('Equipo no encontrado');

    const enGrupo = await this.prisma.grupo_fusionado_equipo.findFirst({
      where: { id_equipo: BigInt(id) },
    });
    if (enGrupo)
      throw new ConflictException(
        'No se puede eliminar: pertenece a un grupo fusionado',
      );

    await this.prisma.$transaction(async (tx) => {
      await tx.equipo_miembro.deleteMany({ where: { id_equipo: BigInt(id) } });
      await tx.equipo.delete({ where: { id: BigInt(id) } });
    });

    return { message: 'Equipo eliminado correctamente' };
  }

  // ─── DATOS AUXILIARES ────────────────────────────────────

  async getSupervisores() {
    const detalles = await this.prisma.usuario_detalle.findMany({
      where: { id_rol: BigInt(2) },
      include: { usuario: true },
    });

    return detalles.map((d) => ({
      id: d.id_empleado.toString(),
      nombre: this.primerNombreApellido(d.nombres, d.apellidos),
      email: d.usuario?.correo_empresarial || '',
      telefono: '',
      avatar: d.url_foto_perfil || '',
    }));
  }

  private buildSupervisor(supervisor: any) {
    if (!supervisor?.usuario_detalle) {
      return {
        id: '',
        nombre: 'Sin Asignar',
        email: '',
        telefono: '',
        avatar: '',
      };
    }

    const d = supervisor.usuario_detalle;
    return {
      id: supervisor.id.toString(),
      nombre: this.primerNombreApellido(d.nombres, d.apellidos),
      email: supervisor.correo_empresarial || '',
      telefono: '',
      avatar: d.url_foto_perfil || '',
    };
  }

  async getCampanias() {
    const campanas = await this.prisma.campana.findMany({
      select: { nombre: true },
      orderBy: { nombre: 'asc' },
    });
    return campanas.map((c) => c.nombre);
  }

  async getEmpleadosDisponibles() {
    const empleados = await this.prisma.usuario_detalle.findMany({
      where: {
        usuario: { estado: 'activo' },
        id_rol: { notIn: [BigInt(1), BigInt(2)] },
      },
      include: { campana: true, rol: true },
      orderBy: { nombres: 'asc' },
      take: 100,
    });

    // Obtener asignaciones actuales
    const asignaciones = await this.prisma.equipo_miembro.findMany({
      include: { equipo: true },
    });

    const equipoByEmpleado = new Map<number, string>();
    asignaciones.forEach((a) => {
      equipoByEmpleado.set(Number(a.id_empleado), a.equipo.nombre);
    });

    return empleados.map((e) => ({
      id: Number(e.id_empleado),
      codigo: '',
      nombre: this.primerNombreApellido(e.nombres, e.apellidos),
      puesto: e.rol?.nombre || 'Empleado',
      campania: e.campana?.nombre || 'Sin Campaña',
      estado: 'Activo' as const,
      productividad: 0,
      fechaRegistro: e.fecha_ingreso?.toISOString().split('T')[0] || '',
      equipoActual: equipoByEmpleado.get(Number(e.id_empleado)) || null,
    }));
  }

  // ─── GRUPOS FUSIONADOS ──────────────────────────────────

  async getGruposFusionados() {
    const grupos = await this.prisma.grupo_fusionado.findMany({
      include: {
        grupo_fusionado_equipo: {
          include: { equipo: { include: { campana: true } } },
        },
      },
      orderBy: { fecha_fusion: 'desc' },
    });

    return Promise.all(
      grupos.map(async (g) => {
        const equiposOriginales = await Promise.all(
          g.grupo_fusionado_equipo.map(async (ge) => {
            const supervisorNombre = ge.supervisor_id
              ? await this.getNombreEmpleado(ge.supervisor_id)
              : '';

            return {
              equipoId: ge.id_equipo.toString(),
              equipoNombre: ge.equipo.nombre,
              supervisorId: ge.supervisor_id?.toString() || '',
              supervisorNombre,
              empleadosIds: (ge.empleado_ids as number[]) || [],
            };
          }),
        );

        return {
          id: g.id.toString(),
          nombre: g.nombre,
          supervisoresIds: equiposOriginales
            .map((eq) => eq.supervisorId)
            .filter(Boolean),
          equiposOriginales,
          empleadosIds: equiposOriginales.flatMap((eq) => eq.empleadosIds),
          fechaFusion: g.fecha_fusion?.toISOString().split('T')[0] || '',
        };
      }),
    );
  }

  async fusionarEquipos(data: FusionarEquiposDto) {
    if (!data.nombre?.trim()) {
      throw new BadRequestException('El nombre del grupo es obligatorio');
    }

    if (!data.equipoIds || data.equipoIds.length < 2) {
      throw new BadRequestException(
        'Se necesitan al menos 2 equipos para fusionar',
      );
    }

    // Verificar que todos los equipos existan y no estén ya fusionados
    const equipos = await Promise.all(
      data.equipoIds.map(async (eqId) => {
        const eq = await this.prisma.equipo.findUnique({
          where: { id: BigInt(eqId) },
        });
        if (!eq) throw new NotFoundException(`Equipo ID ${eqId} no encontrado`);

        const existente = await this.prisma.grupo_fusionado_equipo.findFirst({
          where: { id_equipo: BigInt(eqId) },
        });
        if (existente) {
          throw new ConflictException(
            `El equipo "${eq.nombre}" ya pertenece a otro grupo fusionado`,
          );
        }

        return eq;
      }),
    );

    // Obtener miembros de cada equipo
    const equiposConMiembros = await Promise.all(
      equipos.map(async (eq) => {
        const miembros = await this.prisma.equipo_miembro.findMany({
          where: { id_equipo: eq.id },
          select: { id_empleado: true },
        });

        // Supervisor de la campaña
        const supervisor = eq.id_campana
          ? await this.prisma.usuario_detalle.findFirst({
              where: { id_campana: eq.id_campana, id_rol: BigInt(2) },
            })
          : null;

        return {
          equipoId: eq.id,
          supervisorId: supervisor?.id_empleado || null,
          empleadoIds: miembros.map((m) => Number(m.id_empleado)),
        };
      }),
    );

    // Crear grupo + vínculos en transacción
    const resultado = await this.prisma.$transaction(async (tx) => {
      const nuevoGrupo = await tx.grupo_fusionado.create({
        data: {
          nombre: data.nombre.toUpperCase(),
          fecha_fusion: new Date(),
        },
      });

      for (const eq of equiposConMiembros) {
        await tx.grupo_fusionado_equipo.create({
          data: {
            id_grupo: nuevoGrupo.id,
            id_equipo: eq.equipoId,
            supervisor_id: eq.supervisorId,
            empleado_ids: eq.empleadoIds,
          },
        });

        await tx.equipo.update({
          where: { id: eq.equipoId },
          data: { estado: 'fusionado' },
        });
      }

      return nuevoGrupo;
    });

    // Retornar grupo completo
    const grupoCompleto = await this.prisma.grupo_fusionado.findUnique({
      where: { id: resultado.id },
      include: {
        grupo_fusionado_equipo: {
          include: { equipo: { include: { campana: true } } },
        },
      },
    });

    const equiposOriginales = await Promise.all(
      (grupoCompleto?.grupo_fusionado_equipo || []).map(async (ge) => ({
        equipoId: ge.id_equipo.toString(),
        equipoNombre: ge.equipo.nombre,
        supervisorId: ge.supervisor_id?.toString() || '',
        supervisorNombre: ge.supervisor_id
          ? await this.getNombreEmpleado(ge.supervisor_id)
          : '',
        empleadosIds: (ge.empleado_ids as number[]) || [],
      })),
    );

    return {
      id: resultado.id.toString(),
      nombre: resultado.nombre,
      supervisoresIds: equiposOriginales
        .map((eq) => eq.supervisorId)
        .filter(Boolean),
      equiposOriginales,
      empleadosIds: equiposOriginales.flatMap((eq) => eq.empleadosIds),
      fechaFusion: resultado.fecha_fusion?.toISOString().split('T')[0] || '',
    };
  }

  async editarGrupoFusionado(
    id: string,
    data: {
      nombre?: string;
      agregarEquipos?: { equipoId: string; supervisorId: string }[];
      quitarEquipos?: string[];
    },
  ) {
    const grupo = await this.prisma.grupo_fusionado.findUnique({
      where: { id: BigInt(id) },
      include: { grupo_fusionado_equipo: true },
    });

    if (!grupo) throw new NotFoundException('Grupo fusionado no encontrado');

    await this.prisma.$transaction(async (tx) => {
      if (data.nombre) {
        await tx.grupo_fusionado.update({
          where: { id: BigInt(id) },
          data: { nombre: data.nombre.toUpperCase() },
        });
      }

      if (data.quitarEquipos?.length) {
        for (const eqId of data.quitarEquipos) {
          await tx.grupo_fusionado_equipo.delete({
            where: {
              id_grupo_id_equipo: {
                id_grupo: BigInt(id),
                id_equipo: BigInt(eqId),
              },
            },
          });

          await tx.equipo.update({
            where: { id: BigInt(eqId) },
            data: { estado: 'activo' },
          });
        }
      }

      if (data.agregarEquipos?.length) {
        for (const eq of data.agregarEquipos) {
          const existente = await tx.grupo_fusionado_equipo.findFirst({
            where: { id_equipo: BigInt(eq.equipoId) },
          });
          if (existente) continue;

          const detalle = await tx.usuario_detalle.findUnique({
            where: { id_empleado: BigInt(eq.supervisorId) },
          });

          const empleadoIds = detalle?.id_campana
            ? await this.getEmpleadoIdsByCampanaTx(
                tx,
                detalle.id_campana,
                BigInt(eq.supervisorId),
              )
            : [];

          await tx.grupo_fusionado_equipo.create({
            data: {
              id_grupo: BigInt(id),
              id_equipo: BigInt(eq.equipoId),
              supervisor_id: BigInt(eq.supervisorId),
              empleado_ids: empleadoIds,
            },
          });

          await tx.equipo.update({
            where: { id: BigInt(eq.equipoId) },
            data: { estado: 'fusionado' },
          });
        }
      }
    });

    const grupos = await this.getGruposFusionados();
    return grupos.find((g) => g.id === id) || null;
  }

  async eliminarEquipoDelGrupo(grupoId: string, equipoId: string) {
    const vinculo = await this.prisma.grupo_fusionado_equipo.findUnique({
      where: {
        id_grupo_id_equipo: {
          id_grupo: BigInt(grupoId),
          id_equipo: BigInt(equipoId),
        },
      },
    });

    if (!vinculo) {
      throw new NotFoundException('El equipo no pertenece a este grupo');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.grupo_fusionado_equipo.delete({
        where: {
          id_grupo_id_equipo: {
            id_grupo: BigInt(grupoId),
            id_equipo: BigInt(equipoId),
          },
        },
      });

      await tx.equipo.update({
        where: { id: BigInt(equipoId) },
        data: { estado: 'activo' },
      });

      const restantes = await tx.grupo_fusionado_equipo.count({
        where: { id_grupo: BigInt(grupoId) },
      });

      if (restantes === 0) {
        await tx.grupo_fusionado.delete({ where: { id: BigInt(grupoId) } });
      }
    });

    return { message: 'Equipo removido del grupo correctamente' };
  }

  async eliminarGrupoFusionado(id: string) {
    const grupo = await this.prisma.grupo_fusionado.findUnique({
      where: { id: BigInt(id) },
      include: { grupo_fusionado_equipo: true },
    });
    if (!grupo) throw new NotFoundException('Grupo fusionado no encontrado');

    await this.prisma.$transaction(async (tx) => {
      for (const ge of grupo.grupo_fusionado_equipo) {
        await tx.equipo.update({
          where: { id: ge.id_equipo },
          data: { estado: 'activo' },
        });
      }

      await tx.grupo_fusionado.delete({ where: { id: BigInt(id) } });
    });

    return { message: 'Grupo fusionado eliminado, equipos restaurados' };
  }

  // ─── HELPERS PRIVADOS ────────────────────────────────────

  private primerNombreApellido(nombres: string, apellidos: string): string {
    const primerNombre = nombres.trim().split(/\s+/)[0] || '';
    const primerApellido = apellidos.trim().split(/\s+/)[0] || '';
    return `${primerNombre} ${primerApellido}`.trim();
  }

  private generateCodigo(nombre: string): string {
    return nombre
      .toUpperCase()
      .replace(/\s+/g, '-')
      .replace(/[^A-Z0-9-]/g, '')
      .substring(0, 20);
  }

  private mapEstado(estadoDb: string | null): string {
    switch (estadoDb) {
      case 'activo':
        return 'Activo';
      case 'inactivo':
        return 'En Pausa';
      case 'fusionado':
        return 'Reestructuración';
      default:
        return 'Activo';
    }
  }

  private async getNombreEmpleado(id: bigint): Promise<string> {
    const detalle = await this.prisma.usuario_detalle.findUnique({
      where: { id_empleado: id },
    });
    return detalle
      ? this.primerNombreApellido(detalle.nombres, detalle.apellidos)
      : '';
  }

  private async getMiembrosByEquipo(equipoId: bigint) {
    const miembros = await this.prisma.equipo_miembro.findMany({
      where: { id_equipo: equipoId },
      include: {
        usuario: {
          include: {
            usuario_detalle: {
              include: { campana: true, rol: true },
            },
          },
        },
      },
    });

    return miembros.map((m) => {
      const detalle = m.usuario.usuario_detalle;
      return {
        id: Number(m.id_empleado),
        codigo: '',
        nombre: detalle
          ? this.primerNombreApellido(detalle.nombres, detalle.apellidos)
          : m.usuario.usuario,
        puesto: detalle?.rol?.nombre || 'Empleado',
        campania: detalle?.campana?.nombre || '',
        estado: 'Activo' as const,
        productividad: 0,
        fechaRegistro:
          detalle?.fecha_ingreso?.toISOString().split('T')[0] || '',
      };
    });
  }

  private async getEmpleadoIdsByCampana(
    campanaId: bigint,
    excludeSupervisorId: bigint,
  ): Promise<number[]> {
    const detalles = await this.prisma.usuario_detalle.findMany({
      where: {
        id_campana: campanaId,
        id_empleado: { not: excludeSupervisorId },
      },
      select: { id_empleado: true },
    });
    return detalles.map((d) => Number(d.id_empleado));
  }

  private async getEmpleadoIdsByCampanaTx(
    tx: any,
    campanaId: bigint,
    excludeSupervisorId: bigint,
  ): Promise<number[]> {
    const detalles = await tx.usuario_detalle.findMany({
      where: {
        id_campana: campanaId,
        id_empleado: { not: excludeSupervisorId },
      },
      select: { id_empleado: true },
    });
    return detalles.map((d: any) => Number(d.id_empleado));
  }

  private async calcAsistencia(empleadoIds: number[]): Promise<number> {
    if (empleadoIds.length === 0) return 0;

    const hoy = new Date();
    const inicioMes = new Date(hoy.getFullYear(), hoy.getMonth(), 1);

    const registros = await this.prisma.horario_registro.findMany({
      where: {
        id_empleado: { in: empleadoIds.map(BigInt) },
        entrada: { gte: inicioMes },
      },
      select: { id_empleado: true, fecha: true, estado: true },
    });

    if (registros.length === 0) return 0;

    const puntuales = registros.filter(
      (r) => r.estado === 'puntual' || r.estado === 'temprano',
    ).length;

    return Math.round((puntuales / registros.length) * 100);
  }
}
