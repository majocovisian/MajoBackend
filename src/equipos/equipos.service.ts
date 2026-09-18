import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { EquiposGateway } from './equipos.gateway';
import { CreateEquipoDto } from './dto/create-equipo.dto';
import { UpdateEquipoDto } from './dto/update-equipo.dto';
import { FusionarEquiposDto } from './dto/fusionar-equipos.dto';

@Injectable()
export class EquiposService {
  constructor(
    private prisma: PrismaService,
    private gateway: EquiposGateway,
  ) { }

  async findAll() {
    const equipos = await this.prisma.equipo.findMany({
      include: { supervisor: { include: { usuario_detalle: true } } },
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
          estado: eq.estado || 'Activo',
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
      include: { supervisor: { include: { usuario_detalle: true } } },
    });

    if (!eq) throw new NotFoundException('Equipo no encontrado');

    const miembros = await this.getMiembrosByEquipo(eq.id);
    const asistencia = await this.calcAsistencia(miembros.map((m) => m.id));

    return {
      id: eq.id.toString(),
      nombre: eq.nombre,
      codigo: this.generateCodigo(eq.nombre),
      estado: eq.estado || 'Activo',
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

    const yaTiene = await this.prisma.equipo.findFirst({
      where: { supervisor_id: BigInt(data.supervisorId) },
    });
    if (yaTiene)
      throw new ConflictException('El supervisor ya tiene un equipo asignado');
    const nombreUpper = data.nombre.trim().toUpperCase();
    const duplicado = await this.prisma.equipo.findFirst({
      where: { nombre: nombreUpper },
    });
    if (duplicado)
      throw new ConflictException('Ya existe un equipo con ese nombre');

    // ✅✅ Regla: mínimo 1 empleado al crear
    if (!data.miembroIds || data.miembroIds.length === 0)
      throw new BadRequestException(
        'Debes seleccionar al menos un empleado para crear el equipo',
      );

    const nuevo = await this.prisma.$transaction(async (tx) => {
      const equipo = await tx.equipo.create({
        data: {
          nombre: nombreUpper, // ✅ usa el nombre ya validado
          objetivo: data.objetivo || null,
          estado: data.estado,
          supervisor_id: data.supervisorId ? BigInt(data.supervisorId) : null,
        },
        include: { supervisor: { include: { usuario_detalle: true } } },
      });

      if (data.miembroIds?.length) {
        await tx.equipo_miembro.deleteMany({
          where: { id_empleado: { in: data.miembroIds.map((x) => BigInt(x)) } },
        });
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
    const resultado = {
      id: nuevo.id.toString(),
      nombre: nuevo.nombre,
      codigo: this.generateCodigo(nuevo.nombre),
      estado: nuevo.estado || 'Activo',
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

    this.gateway.notificarEquipoCreado(resultado);
    return resultado;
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
    if (data.estado) updateData.estado = data.estado;
    if (data.supervisorId !== undefined) {
      updateData.supervisor_id = data.supervisorId
        ? BigInt(data.supervisorId)
        : null;
    }
    if (
      data.supervisorId !== undefined &&
      data.supervisorId !== null &&
      BigInt(data.supervisorId) !== equipo.supervisor_id
    ) {
      const otro = await this.prisma.equipo.findFirst({
        where: {
          supervisor_id: BigInt(data.supervisorId),
          NOT: { id: BigInt(id) },
        },
      });
      if (otro)
        throw new ConflictException('El supervisor ya tiene otro equipo asignado');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.equipo.update({ where: { id: BigInt(id) }, data: updateData });

      if (data.miembroIds !== undefined) {
        await tx.equipo_miembro.deleteMany({
          where: { id_equipo: BigInt(id) },
        });
        if (data.miembroIds.length > 0) {
          await tx.equipo_miembro.deleteMany({
            where: {
              id_empleado: { in: data.miembroIds.map((x) => BigInt(x)) },
              NOT: { id_equipo: BigInt(id) },
            },
          });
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
      include: { supervisor: { include: { usuario_detalle: true } } },
    });

    const miembros = await this.getMiembrosByEquipo(BigInt(id));
    const resultado = {
      id: actualizado!.id.toString(),
      nombre: actualizado!.nombre,
      codigo: this.generateCodigo(actualizado!.nombre),
      estado: actualizado!.estado || 'Activo',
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

    this.gateway.notificarEquipoActualizado(resultado);
    return resultado;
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

    this.gateway.notificarEquipoEliminado(id);
    return { message: 'Equipo eliminado correctamente' };
  }

  async getSupervisores() {
    const detalles = await this.prisma.usuario_detalle.findMany({
      where: { id_rol: BigInt(2), usuario: { estado: 'activo' } },
      include: { usuario: true },
    });

    // 🔥 FIX: Buscar CUALQUIER equipo asignado al supervisor, sin importar su estado.
    // Si tiene un equipo (aunque esté Inactivo por fusión), NO debe aparecer en el select.
    const conEquipo = await this.prisma.equipo.findMany({
      where: {
        supervisor_id: { not: null }
        // Eliminamos "estado: 'Activo'" para que cuente también equipos inactivos
      },
      select: { supervisor_id: true },
    });

    const tieneSet = new Set(conEquipo.map((e) => e.supervisor_id!.toString()));

    return detalles.map((d) => ({
      id: d.id_empleado.toString(),
      nombre: this.primerNombreApellido(d.nombres, d.apellidos),
      email: d.usuario?.correo_empresarial || '',
      telefono: '',
      avatar: d.url_foto_perfil || '',
      tieneEquipo: tieneSet.has(d.id_empleado.toString()),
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

  async getEmpleadosDisponibles() {
    const empleados = await this.prisma.usuario_detalle.findMany({
      where: {
        usuario: { estado: 'activo' },
        id_rol: { notIn: [BigInt(1), BigInt(2)] },
      },
      include: { campana: true, rol: true },
      orderBy: { nombres: 'asc' },
    });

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
      avatar: e.url_foto_perfil || '',
    }));
  }

  async getGruposFusionados() {
    const grupos = await this.prisma.grupo_fusionado.findMany({
      include: { grupo_fusionado_equipo: { include: { equipo: true } } },
      orderBy: { fecha_fusion: 'desc' },
    });

    return Promise.all(
      grupos.map(async (g) => {
        const equiposOriginales = await Promise.all(
          g.grupo_fusionado_equipo.map(async (ge) => {
            let supervisorNombre = '';
            let supervisorAvatar = '';

            if (ge.supervisor_id) {
              const supervisorDetalle =
                await this.prisma.usuario_detalle.findUnique({
                  where: { id_empleado: ge.supervisor_id },
                  include: { usuario: true },
                });

              if (supervisorDetalle) {
                supervisorNombre = this.primerNombreApellido(
                  supervisorDetalle.nombres,
                  supervisorDetalle.apellidos,
                );
                supervisorAvatar = supervisorDetalle.url_foto_perfil || '';
              }
            }

            const miembrosActuales = await this.prisma.equipo_miembro.findMany({
              where: { id_equipo: ge.id_equipo },
              select: { id_empleado: true },
            });

            return {
              equipoId: ge.id_equipo.toString(),
              equipoNombre: ge.equipo.nombre,
              supervisorId: ge.supervisor_id?.toString() || '',
              supervisorNombre,
              supervisorAvatar,
              empleadosIds: miembrosActuales.map((m) => Number(m.id_empleado)),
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
    if (!data.nombre?.trim())
      throw new BadRequestException('El nombre del grupo es obligatorio');
    if (!data.equipoIds || data.equipoIds.length < 2)
      throw new BadRequestException(
        'Se necesitan al menos 2 equipos para fusionar',
      );

    const equipos = await Promise.all(
      data.equipoIds.map(async (eqId) => {
        const eq = await this.prisma.equipo.findUnique({
          where: { id: BigInt(eqId) },
        });
        if (!eq) throw new NotFoundException(`Equipo ID ${eqId} no encontrado`);

        const existente = await this.prisma.grupo_fusionado_equipo.findFirst({
          where: { id_equipo: BigInt(eqId) },
        });
        if (existente)
          throw new ConflictException(
            `El equipo "${eq.nombre}" ya pertenece a otro grupo fusionado`,
          );
        return eq;
      }),
    );

    const equiposConMiembros = await Promise.all(
      equipos.map(async (eq) => {
        const miembros = await this.prisma.equipo_miembro.findMany({
          where: { id_equipo: eq.id },
          select: { id_empleado: true },
        });
        return {
          equipoId: eq.id,
          supervisorId: eq.supervisor_id,
          empleadoIds: miembros.map((m) => Number(m.id_empleado)),
        };
      }),
    );

    const resultado = await this.prisma.$transaction(async (tx) => {
      const nuevoGrupo = await tx.grupo_fusionado.create({
        data: { nombre: data.nombre.toUpperCase(), fecha_fusion: new Date() },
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
          data: { estado: 'Inactivo' },
        });
      }
      return nuevoGrupo;
    });

    const grupoCompleto = await this.prisma.grupo_fusionado.findUnique({
      where: { id: resultado.id },
      include: { grupo_fusionado_equipo: { include: { equipo: true } } },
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

    const grupoFinal = {
      id: resultado.id.toString(),
      nombre: resultado.nombre,
      supervisoresIds: equiposOriginales
        .map((eq) => eq.supervisorId)
        .filter(Boolean),
      equiposOriginales,
      empleadosIds: equiposOriginales.flatMap((eq) => eq.empleadosIds),
      fechaFusion: resultado.fecha_fusion?.toISOString().split('T')[0] || '',
    };

    this.gateway.notificarEquiposFusionados(grupoFinal);
    return grupoFinal;
  }

  async eliminarEquiposDeSupervisor(supervisorId: bigint) {
    const equipos = await this.prisma.equipo.findMany({
      where: { supervisor_id: supervisorId },
    });

    for (const eq of equipos) {
      // 1) Si estaba fusionado → sacarlo del grupo (y disolver si queda 1 equipo)
      const vinculo = await this.prisma.grupo_fusionado_equipo.findFirst({
        where: { id_equipo: eq.id },
      });
      if (vinculo) {
        await this.prisma.grupo_fusionado_equipo.delete({
          where: {
            id_grupo_id_equipo: { id_grupo: vinculo.id_grupo, id_equipo: eq.id },
          },
        });
        const restantes = await this.prisma.grupo_fusionado_equipo.count({
          where: { id_grupo: vinculo.id_grupo },
        });
        if (restantes < 2) {
          const resto = await this.prisma.grupo_fusionado_equipo.findMany({
            where: { id_grupo: vinculo.id_grupo },
          });
          for (const r of resto) {
            await this.prisma.equipo.update({
              where: { id: r.id_equipo },
              data: { estado: 'Activo' }, // el otro equipo vuelve a la vida normal
            });
            await this.prisma.grupo_fusionado_equipo.delete({
              where: {
                id_grupo_id_equipo: { id_grupo: r.id_grupo, id_equipo: r.id_equipo },
              },
            });
          }
          await this.prisma.grupo_fusionado.delete({ where: { id: vinculo.id_grupo } });
          this.gateway.notificarGrupoEliminado(vinculo.id_grupo.toString());
        }
      }

      // 2) DESINTEGRAR: libera empleados y elimina el equipo
      // ✅ Transacción interactiva en vez del array-batch: mismo resultado,
      // evita el warning de pg "client is already executing a query".
      await this.prisma.$transaction(async (tx) => {
        await tx.equipo_miembro.deleteMany({ where: { id_equipo: eq.id } });
        await tx.equipo.delete({ where: { id: eq.id } });
      });
      this.gateway.notificarEquipoEliminado(eq.id.toString());
    }
    return { equiposEliminados: equipos.length };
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
            data: { estado: 'Activo' },
          });
        }
      }

      if (data.agregarEquipos?.length) {
        for (const eq of data.agregarEquipos) {
          const existente = await tx.grupo_fusionado_equipo.findFirst({
            where: { id_equipo: BigInt(eq.equipoId) },
          });
          if (existente) continue;

          const miembros = await tx.equipo_miembro.findMany({
            where: { id_equipo: BigInt(eq.equipoId) },
            select: { id_empleado: true },
          });

          await tx.grupo_fusionado_equipo.create({
            data: {
              id_grupo: BigInt(id),
              id_equipo: BigInt(eq.equipoId),
              supervisor_id: BigInt(eq.supervisorId),
              empleado_ids: miembros.map((m: any) => Number(m.id_empleado)),
            },
          });
          await tx.equipo.update({
            where: { id: BigInt(eq.equipoId) },
            data: { estado: 'Inactivo' },
          });
        }
      }
    });

    const grupos = await this.getGruposFusionados();
    const grupoActualizado = grupos.find((g) => g.id === id) || null;
    if (grupoActualizado)
      this.gateway.notificarGrupoActualizado(grupoActualizado);

    return grupoActualizado;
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
    if (!vinculo)
      throw new NotFoundException('El equipo no pertenece a este grupo');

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
        data: { estado: 'Activo' },
      });

      const restantes = await tx.grupo_fusionado_equipo.count({
        where: { id_grupo: BigInt(grupoId) },
      });
      if (restantes === 0)
        await tx.grupo_fusionado.delete({ where: { id: BigInt(grupoId) } });
    });

    const grupos = await this.getGruposFusionados();
    const grupoActualizado = grupos.find((g) => g.id === grupoId) || null;
    if (grupoActualizado)
      this.gateway.notificarGrupoActualizado(grupoActualizado);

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
          data: { estado: 'Activo' },
        });
      }
      await tx.grupo_fusionado.delete({ where: { id: BigInt(id) } });
    });

    this.gateway.notificarGrupoEliminado(id);
    return { message: 'Grupo fusionado eliminado, equipos restaurados' };
  }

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
        usuario: { include: { usuario_detalle: { include: { rol: true } } } },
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
        estado: 'Activo' as const,
        productividad: 0,
        fechaRegistro:
          detalle?.fecha_ingreso?.toISOString().split('T')[0] || '',
        avatar: detalle?.url_foto_perfil || '',
      };
    });
  }

  private async calcAsistencia(empleadoIds: number[]): Promise<number> {
    if (empleadoIds.length === 0) return 0;

    const hoy = new Date();
    const inicioMes = new Date(hoy.getFullYear(), hoy.getMonth(), 1);

    const empleadosHorarios = await this.prisma.empleado_horario.findMany({
      where: {
        id_empleado: { in: empleadoIds.map(BigInt) },
        OR: [{ fecha_fin: null }, { fecha_fin: { gte: hoy } }],
      },
      include: { horario: { include: { horario_dias: true } } },
    });

    const diasLaborablesPorEmpleado = new Map<string, Set<number>>();
    empleadosHorarios.forEach((eh) => {
      const empId = eh.id_empleado.toString();
      const dias = new Set<number>();
      eh.horario?.horario_dias.forEach((hd) => {
        if (hd.es_laborable) dias.add(hd.dia_semana);
      });
      diasLaborablesPorEmpleado.set(empId, dias);
    });

    const feriados = await this.prisma.feriado.findMany({
      where: { fecha: { gte: inicioMes, lte: hoy } },
      select: { fecha: true, es_laborable: true },
    });

    const feriadosMap = new Map<string, boolean>();
    feriados.forEach((f) =>
      feriadosMap.set(
        f.fecha.toISOString().split('T')[0],
        f.es_laborable ?? false,
      ),
    );

    let totalDiasLaborablesEsperados = 0;
    let totalAsistenciasPuntuales = 0;

    const registros = await this.prisma.horario_registro.findMany({
      where: {
        id_empleado: { in: empleadoIds.map(BigInt) },
        fecha: { gte: inicioMes, lte: hoy },
      },
      select: { id_empleado: true, fecha: true, estado: true },
    });

    const asistenciaMap = new Map<string, Set<string>>();
    registros.forEach((r) => {
      if (r.estado === 'puntual' || r.estado === 'temprano') {
        const empId = r.id_empleado.toString();
        const fechaStr = r.fecha.toISOString().split('T')[0];
        if (!asistenciaMap.has(empId)) asistenciaMap.set(empId, new Set());
        asistenciaMap.get(empId)!.add(fechaStr);
      }
    });

    for (const empId of empleadoIds) {
      const diasSemanaLaborales =
        diasLaborablesPorEmpleado.get(empId.toString()) ||
        new Set([1, 2, 3, 4, 5]);
      const actual = new Date(inicioMes);

      while (actual <= hoy) {
        const diaSemana = actual.getDay();
        const fechaStr = actual.toISOString().split('T')[0];
        let esLaborable = diasSemanaLaborales.has(diaSemana);

        if (feriadosMap.has(fechaStr)) esLaborable = feriadosMap.get(fechaStr)!;

        if (esLaborable) {
          totalDiasLaborablesEsperados++;
          if (asistenciaMap.get(empId.toString())?.has(fechaStr))
            totalAsistenciasPuntuales++;
        }
        actual.setDate(actual.getDate() + 1);
      }
    }

    if (totalDiasLaborablesEsperados === 0) return 0;
    return Math.round(
      (totalAsistenciasPuntuales / totalDiasLaborablesEsperados) * 100,
    );
  }
}
