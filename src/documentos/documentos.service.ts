import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../core/prisma/prisma.service';
import { DocumentosGateway } from './documentos.gateway';
import { CrearDocumentoDto } from './dto/crear-documento.dto';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import AdmZip from 'adm-zip';
import { existsSync, readFileSync, unlinkSync } from 'fs';
import { join } from 'path';

const MAX_ARCHIVE_FILES = 500;
const MAX_ARCHIVE_BYTES = 100 * 1024 * 1024;
const DIAS_VIGENCIA_DOCUMENTO = 15;

@Injectable()
export class DocumentosService {
  private readonly logger = new Logger(DocumentosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: DocumentosGateway,
  ) { }

  private fechaLimiteVigencia() {
    return new Date(Date.now() - DIAS_VIGENCIA_DOCUMENTO * 24 * 60 * 60 * 1000);
  }

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async eliminarDocumentosVencidos() {
    const vencidos = await this.prisma.documentos.findMany({
      where: { fecha_subida: { lt: this.fechaLimiteVigencia() } },
      select: { id: true, ruta_archivo: true },
    });
    if (vencidos.length === 0) return;

    for (const doc of vencidos) {
      const ruta = join(process.cwd(), doc.ruta_archivo.replace(/^\/+/, ''));
      try {
        if (existsSync(ruta)) unlinkSync(ruta);
      } catch (error) {
        this.logger.warn(`No se pudo borrar el archivo ${ruta}: ${error}`);
      }
    }
    await this.prisma.documentos.deleteMany({
      where: { id: { in: vencidos.map((d) => d.id) } },
    });
    this.logger.log(`Documentos vencidos eliminados: ${vencidos.length}`);
    this.gateway.notificar('VENCIDOS');
  }

  private normalizarRol(user: JwtPayload) {
    const rol = String(user.rol ?? '').toLowerCase().trim();
    if (rol === 'administrador' || rol === 'administrator') return 'admin';
    if (rol === 'supervisor de ventas' || rol === 'supervisor de operaciones') return 'supervisor';
    return rol;
  }

  async listarDocumentos(user: JwtPayload, supervisorId?: string) {
    const rol = this.normalizarRol(user);
    if (rol !== 'admin' && rol !== 'supervisor' && rol !== 'empleado' && rol !== 'practicante') {
      throw new ForbiddenException('No tienes permisos para consultar documentos');
    }
    const idEmpleado = BigInt(user.id_empleado ?? user.id);
    const filtroUsuario = rol === 'admin' && supervisorId && supervisorId !== 'todos'
      ? { id_empleado: BigInt(supervisorId) }
      : rol === 'supervisor' || rol === 'empleado' || rol === 'practicante' ? { id_empleado: idEmpleado } : {};
    const documentos = await this.prisma.documentos.findMany({
      where: { ...filtroUsuario, fecha_subida: { gte: this.fechaLimiteVigencia() } },
      orderBy: { fecha_subida: 'desc' },
      include: { usuario: { include: { usuario_detalle: true } } },
    });
    return documentos.map((doc) => ({
      id: doc.id.toString(),
      nombre_archivo: doc.nombre_archivo,
      categoria: doc.categoria,
      ruta_archivo: doc.ruta_archivo,
      peso_bytes: doc.peso_bytes?.toString() ?? '0',
      fecha_subida: doc.fecha_subida,
      supervisorId: doc.id_empleado.toString(),
      supervisor: doc.usuario.usuario_detalle
        ? `${doc.usuario.usuario_detalle.nombres} ${doc.usuario.usuario_detalle.apellidos}`.trim()
        : doc.usuario.usuario,
      foto: doc.usuario.usuario_detalle?.url_foto_perfil ?? null,
    }));
  }

  async listarPorEmpleado(user: JwtPayload, empleadoId: bigint) {
    const rol = this.normalizarRol(user);
    const usuarioId = BigInt(user.id_empleado ?? user.id);
    if (rol !== 'admin' && rol !== 'supervisor' && rol !== 'empleado' && rol !== 'practicante') {
      throw new ForbiddenException('No tienes permisos para consultar documentos');
    }
    if ((rol === 'empleado' || rol === 'practicante') && usuarioId !== empleadoId) {
      throw new ForbiddenException('Solo puedes consultar tus documentos');
    }

    const ids = await this.getSupervisoresDelScope(empleadoId);
    const consultaPropiaSupervisor = rol === 'supervisor' && empleadoId === usuarioId;
    if (rol === 'supervisor' && !consultaPropiaSupervisor && !ids.includes(usuarioId)) {
      throw new ForbiddenException('El empleado no pertenece a tu equipo');
    }

    const documentos = await this.prisma.documentos.findMany({
      where: {
        id_empleado: { in: rol === 'admin' ? ids : rol === 'supervisor' ? [usuarioId] : ids },
        fecha_subida: { gte: this.fechaLimiteVigencia() },
      },
      orderBy: { fecha_subida: 'desc' },
    });
    return documentos.map((doc) => ({ ...doc, id: doc.id.toString(), id_empleado: doc.id_empleado.toString(), peso_bytes: doc.peso_bytes?.toString() ?? '0' }));
  }

  async crearZip(user: JwtPayload, empleadoId?: string) {
    const rol = this.normalizarRol(user);
    if (rol !== 'admin' && rol !== 'supervisor') {
      throw new ForbiddenException('No tienes permisos para descargar documentos');
    }

    const idEmpleado = BigInt(user.id_empleado ?? user.id);
    const where: any = { fecha_subida: { gte: this.fechaLimiteVigencia() } };
    if (empleadoId && empleadoId !== 'todos') {
      where.id_empleado = BigInt(empleadoId);
    } else if (rol === 'supervisor') {
      where.id_empleado = idEmpleado;
    }

    const documentos = await this.prisma.documentos.findMany({
      where,
      orderBy: { fecha_subida: 'desc' },
      take: MAX_ARCHIVE_FILES + 1,
    });
    if (documentos.length > MAX_ARCHIVE_FILES) {
      throw new BadRequestException('La descarga supera el máximo de archivos permitido');
    }

    const totalBytes = documentos.reduce(
      (total, documento) => total + Number(documento.peso_bytes ?? 0),
      0,
    );
    if (totalBytes > MAX_ARCHIVE_BYTES) {
      throw new BadRequestException('La descarga supera el tamaño máximo permitido');
    }

    const zip = new AdmZip();
    documentos.forEach((documento) => {
      const ruta = join(process.cwd(), documento.ruta_archivo.replace(/^\/uploads\/?/, ''));
      if (existsSync(ruta)) {
        zip.addFile(documento.nombre_archivo, readFileSync(ruta));
      }
    });
    return zip.toBuffer();
  }

  async crearDocumento(user: JwtPayload, dto: CrearDocumentoDto, archivo?: Express.Multer.File) {
    if (this.normalizarRol(user) !== 'supervisor') {
      throw new ForbiddenException('Solo los supervisores pueden subir documentos');
    }
    if (!archivo) throw new BadRequestException('Debe seleccionar un archivo');
    const creado = await this.prisma.documentos.create({
      data: {
        id_empleado: BigInt(user.id_empleado ?? user.id),
        nombre_archivo: archivo.originalname,
        categoria: dto.categoria ?? 'General',
        ruta_archivo: `/uploads/documentos/${archivo.filename}`,
        peso_bytes: BigInt(archivo.size),
      },
    });
    this.gateway.notificar('SUBIDO');
    return creado;
  }

  async eliminarDocumento(user: JwtPayload, docId: bigint) {
    const rol = this.normalizarRol(user);
    const idEmpleado = BigInt(user.id_empleado ?? user.id);
    if (rol !== 'admin' && rol !== 'supervisor') {
      throw new ForbiddenException('No tienes permisos para eliminar documentos');
    }
    const eliminado = await this.prisma.documentos.delete({
      where: rol === 'supervisor' ? { id: docId, id_empleado: idEmpleado } : { id: docId },
    });
    this.gateway.notificar('ELIMINADO');
    return eliminado;
  }

  private async getSupervisoresDelScope(empleadoId: bigint): Promise<bigint[]> {
    const misEquipos = await this.prisma.equipo_miembro.findMany({
      where: { id_empleado: empleadoId },
      select: { id_equipo: true },
    });
    const equipoIds = misEquipos.map((e) => e.id_equipo);
    if (equipoIds.length === 0) return [];

    const vinculos = await this.prisma.grupo_fusionado_equipo.findMany({
      where: { id_equipo: { in: equipoIds } },
      select: { id_grupo: true },
    });
    const grupoIds = [...new Set(vinculos.map((v) => v.id_grupo))];

    let todosEquipoIds = equipoIds;
    if (grupoIds.length > 0) {
      const hermanos = await this.prisma.grupo_fusionado_equipo.findMany({
        where: { id_grupo: { in: grupoIds } },
        select: { id_equipo: true },
      });
      todosEquipoIds = [
        ...new Set([...equipoIds, ...hermanos.map((h) => h.id_equipo)]),
      ];
    }

    const equipos = await this.prisma.equipo.findMany({
      where: { id: { in: todosEquipoIds } },
      select: { supervisor_id: true },
    });
    return [
      ...new Set(
        equipos
          .map((e) => e.supervisor_id)
          .filter((s): s is bigint => s !== null),
      ),
    ];
  }
}
