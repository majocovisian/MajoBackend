// src/equipos/equipos.service.ts
import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateEquipoDto } from './dto/create-equipo.dto';
import { UpdateEquipoDto } from './dto/update-equipo.dto';
import { FusionarEquiposDto } from './dto/fusionar-equipos.dto';

@Injectable()
export class EquiposService {
  constructor(private prisma: PrismaService) {}

  // ─── EQUIPOS ÚNICOS ──────────────────────────────────────
  async findAll() {
    const equipos = await this.prisma.equipo.findMany({
      include: { campana: true },
      orderBy: { creado_en: 'desc' },
    });

    return Promise.all(
      equipos.map(async (eq) => {
        const supervisor = await this.getSupervisorByCampana(eq.id_campana);

        return {
          id: eq.id.toString(),
          nombre: eq.nombre,
          codigo: this.generateCodigo(eq.nombre), // Generado al vuelo
          campania: eq.campana?.nombre || 'Sin Campaña',
          estado: this.mapEstado(eq.estado),
          supervisor: supervisor || {
            id: '',
            nombre: 'Sin Asignar',
            email: '',
            telefono: '',
            avatar: '',
          },
          objetivo: eq.objetivo || '',
          descripcion: '',
          turno: '',
          ubicacion: '',
          fechaCreacion: eq.creado_en?.toISOString().split('T')[0] || '',
          productividad: 0,
          asistencia: 0,
          miembros: [],
        };
      }),
    );
  }

  async create(data: CreateEquipoDto) {
    // ✅ data.campania ahora es string seguro, no 'string | undefined'
    const campana = await this.prisma.campana.findUnique({
      where: { nombre: data.campania },
    });

    if (!campana) {
      throw new NotFoundException(`Campaña '${data.campania}' no encontrada`);
    }

    const nuevo = await this.prisma.equipo.create({
      data: {
        nombre: data.nombre,
        id_campana: campana.id,
        // ✅ USO SEGURO CON VALOR POR DEFECTO
        objetivo: data.objetivo || null,
        estado: data.estado?.toLowerCase() === 'activo' ? 'activo' : 'inactivo',
      },
      include: { campana: true },
    });

    const supervisor = await this.getSupervisorByCampana(nuevo.id_campana);

    return {
      id: nuevo.id.toString(),
      nombre: nuevo.nombre,
      codigo: this.generateCodigo(nuevo.nombre),
      campania: nuevo.campana?.nombre || '',
      estado: this.mapEstado(nuevo.estado),
      supervisor: supervisor || {
        id: '',
        nombre: 'Sin Asignar',
        email: '',
        telefono: '',
        avatar: '',
      },
      objetivo: nuevo.objetivo || '',
      descripcion: '',
      turno: '',
      ubicacion: '',
      fechaCreacion: nuevo.creado_en?.toISOString().split('T')[0] || '',
      productividad: 0,
      asistencia: 0,
      miembros: [],
    };
  }

  async update(id: string, data: UpdateEquipoDto) {
    const equipo = await this.prisma.equipo.findUnique({
      where: { id: BigInt(id) },
    });
    if (!equipo) throw new NotFoundException('Equipo no encontrado');

    const updateData: any = {};
    if (data.nombre) updateData.nombre = data.nombre;
    if (data.objetivo !== undefined) updateData.objetivo = data.objetivo;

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

    const actualizado = await this.prisma.equipo.update({
      where: { id: BigInt(id) },
      data: updateData,
      include: { campana: true },
    });

    const supervisor = await this.getSupervisorByCampana(
      actualizado.id_campana,
    );

    return {
      id: actualizado.id.toString(),
      nombre: actualizado.nombre,
      codigo: this.generateCodigo(actualizado.nombre),
      campania: actualizado.campana?.nombre || '',
      estado: this.mapEstado(actualizado.estado),
      supervisor: supervisor || {
        id: '',
        nombre: 'Sin Asignar',
        email: '',
        telefono: '',
        avatar: '',
      },
      objetivo: actualizado.objetivo || '',
      descripcion: '',
      turno: '',
      ubicacion: '',
      fechaCreacion: actualizado.creado_en?.toISOString().split('T')[0] || '',
      productividad: 0,
      asistencia: 0,
      miembros: [],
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

    await this.prisma.equipo.delete({ where: { id: BigInt(id) } });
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
      nombre: `${d.nombres} ${d.apellidos}`,
      email: d.usuario?.correo_empresarial || '',
      telefono: '',
      avatar: d.url_foto_perfil || '',
    }));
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
        id_rol: { not: BigInt(2) },
      },
      include: { campana: true, rol: true },
      take: 50,
    });

    return empleados.map((e) => ({
      id: Number(e.id_empleado),
      codigo: `EMP-${e.id_empleado.toString()}`,
      nombre: `${e.nombres} ${e.apellidos}`,
      puesto: e.rol?.nombre || 'Empleado',
      campania: e.campana?.nombre || 'Sin Campaña',
      estado: 'Activo' as const,
      productividad: 0,
      fechaRegistro: e.fecha_ingreso?.toISOString().split('T')[0] || '',
    }));
  }

  // ─── GRUPOS FUSIONADOS ──────────────────────────────────
  async getGruposFusionados() {
    const grupos = await this.prisma.grupo_fusionado.findMany({
      include: {
        // ✅ Nombre exacto según tu schema
        grupo_fusionado_equipo: {
          include: { equipo: { include: { campana: true } } },
        },
      },
      orderBy: { fecha_fusion: 'desc' },
    });

    return grupos.map((g) => ({
      id: g.id.toString(),
      nombre: g.nombre,
      supervisoresIds: g.grupo_fusionado_equipo
        .map((ge) => ge.supervisor_id?.toString())
        .filter(Boolean) as string[],
      equiposOriginales: g.grupo_fusionado_equipo.map((ge) => ({
        equipoId: ge.id_equipo.toString(),
        equipoNombre: ge.equipo.nombre,
        supervisorId: ge.supervisor_id?.toString() || '',
        supervisorNombre: '',
        empleadosIds: (ge.empleado_ids as number[]) || [],
      })),
      empleadosIds: g.grupo_fusionado_equipo.flatMap(
        (ge) => (ge.empleado_ids as number[]) || [],
      ),
      fechaFusion: g.fecha_fusion?.toISOString().split('T')[0] || '',
    }));
  }

  async fusionarEquipos(data: FusionarEquiposDto) {
    const nuevoGrupo = await this.prisma.grupo_fusionado.create({
      data: {
        nombre: data.nombre,
        fecha_fusion: new Date(),
      },
    });

    return {
      id: nuevoGrupo.id.toString(),
      nombre: nuevoGrupo.nombre,
      supervisoresIds: data.supervisoresIds,
      equiposOriginales: [],
      empleadosIds: [],
      fechaFusion: nuevoGrupo.fecha_fusion?.toISOString().split('T')[0] || '',
    };
  }

  async eliminarGrupoFusionado(id: string) {
    const grupo = await this.prisma.grupo_fusionado.findUnique({
      where: { id: BigInt(id) },
    });
    if (!grupo) throw new NotFoundException('Grupo fusionado no encontrado');

    await this.prisma.grupo_fusionado_equipo.deleteMany({
      where: { id_grupo: BigInt(id) },
    });
    await this.prisma.grupo_fusionado.delete({ where: { id: BigInt(id) } });

    return { message: 'Grupo fusionado eliminado' };
  }

  // ─── HELPERS PRIVADOS ────────────────────────────────────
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

  private async getSupervisorByCampana(campanaId: bigint | null) {
    if (!campanaId) return null;
    const detalle = await this.prisma.usuario_detalle.findFirst({
      where: { id_campana: campanaId, id_rol: BigInt(2) },
      include: { usuario: true },
    });

    if (!detalle) return null;
    return {
      id: detalle.id_empleado.toString(),
      nombre: `${detalle.nombres} ${detalle.apellidos}`,
      email: detalle.usuario?.correo_empresarial || '',
      telefono: '',
      avatar: detalle.url_foto_perfil || '',
    };
  }
}
