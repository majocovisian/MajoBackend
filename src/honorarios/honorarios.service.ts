import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { HonorariosGateway } from './honorarios.gateway';
import { unlinkSync, existsSync, statSync } from 'fs';
import { join } from 'path';
import AdmZip from 'adm-zip';
import { readFileSync } from 'fs';

const MAX_ARCHIVE_FILES = 500;
const MAX_ARCHIVE_BYTES = 100 * 1024 * 1024;

const MESES_NOMBRES = [
  'ENERO',
  'FEBRERO',
  'MARZO',
  'ABRIL',
  'MAYO',
  'JUNIO',
  'JULIO',
  'AGOSTO',
  'SEPTIEMBRE',
  'OCTUBRE',
  'NOVIEMBRE',
  'DICIEMBRE',
];

@Injectable()
export class HonorariosService {
  constructor(
    private prisma: PrismaService,
    private gateway: HonorariosGateway,
  ) {}

  async getEmpleadoInfo(empleadoId: number) {
    return this.prisma.usuario_detalle.findUnique({
      where: { id_empleado: BigInt(empleadoId) },
    });
  }

  async subirRecibo(data: {
    empleadoId: number;
    mes: number;
    anio: number;
    rutaArchivo: string;
    rutaFoto: string | null;
    nombreOriginal: string;
    tipoArchivo: string;
    pesoBytes: number;
  }) {
    const existente = await this.prisma.recibos_honorarios.findFirst({
      where: {
        id_empleado: BigInt(data.empleadoId),
        mes: data.mes,
        anio: data.anio,
      },
    });

    let resultado: any;

    if (existente) {
      this.borrarArchivos(existente.ruta_archivo, existente.ruta_foto);
      const actualizado = await this.prisma.recibos_honorarios.update({
        where: { id: existente.id },
        data: {
          ruta_archivo: data.rutaArchivo,
          ruta_foto: data.rutaFoto,
          nombre_original: data.nombreOriginal,
          estado: 'reemplazado',
        },
      });
      resultado = {
        id: actualizado.id.toString(),
        estado: 'reemplazado',
        mensaje: 'Recibo reemplazado correctamente',
      };
    } else {
      const nuevo = await this.prisma.recibos_honorarios.create({
        data: {
          id_empleado: BigInt(data.empleadoId),
          mes: data.mes,
          anio: data.anio,
          ruta_archivo: data.rutaArchivo,
          ruta_foto: data.rutaFoto,
          nombre_original: data.nombreOriginal,
          estado: 'subido',
        },
      });
      resultado = {
        id: nuevo.id.toString(),
        estado: 'subido',
        mensaje: 'Recibo subido correctamente',
      };
    }

    const empleado = await this.getEmpleadoInfo(data.empleadoId);
    this.gateway.notificarReciboSubido({
      ...resultado,
      empleadoId: data.empleadoId,
      empleadoNombre: empleado
        ? `${empleado.apellidos} ${empleado.nombres}`
        : 'Desconocido',
      mes: data.mes,
      anio: data.anio,
      periodo: `${MESES_NOMBRES[data.mes - 1]} ${data.anio}`,
    });

    return resultado;
  }

  async getMiEstado(empleadoId: number) {
    const ahora = new Date();
    const mesActual = ahora.getMonth() + 1;
    const anioActual = ahora.getFullYear();

    const recibo = await this.prisma.recibos_honorarios.findFirst({
      where: {
        id_empleado: BigInt(empleadoId),
        mes: mesActual,
        anio: anioActual,
      },
    });

    return {
      mesActual,
      anioActual,
      mesNombre: MESES_NOMBRES[mesActual - 1],
      puedeSubir: !recibo,
      yaEnvio: !!recibo,
      recibo: recibo
        ? {
            id: recibo.id.toString(),
            estado: recibo.estado,
            nombreArchivo: recibo.nombre_original,
            fecha: recibo.creado_en?.toISOString().split('T')[0] || '',
          }
        : null,
    };
  }

  async getMisRecibos(empleadoId: number) {
    const recibos = await this.prisma.recibos_honorarios.findMany({
      where: { id_empleado: BigInt(empleadoId) },
      orderBy: [{ anio: 'desc' }, { mes: 'desc' }],
    });

    return recibos.map((r) => ({
      id: r.id.toString(),
      mes: r.mes,
      anio: r.anio,
      mesNombre: MESES_NOMBRES[r.mes - 1],
      periodo: `${MESES_NOMBRES[r.mes - 1]} ${r.anio}`,
      estado: r.estado,
      nombreArchivo: r.nombre_original,
      fecha: r.creado_en?.toISOString().split('T')[0] || '',
    }));
  }

  async getListaAdmin(mes: number, anio: number) {
    const empleados = await this.prisma.usuario_detalle.findMany({
      where: {
        usuario: { estado: 'activo' },
        rol: {
          nombre: {
            in: ['Empleado', 'Practicante', 'Supervisor'],
          },
        },
      },
      include: {
        rol: { select: { nombre: true } },
      },
      orderBy: { apellidos: 'asc' },
    });

    const recibos = await this.prisma.recibos_honorarios.findMany({
      where: { mes, anio },
    });

    const recibosMap = new Map(recibos.map((r) => [Number(r.id_empleado), r]));

    return empleados.map((emp) => {
      const recibo = recibosMap.get(Number(emp.id_empleado));
      const nombreCompleto = `${emp.apellidos} ${emp.nombres}`;
      return {
        id: recibo?.id.toString() || `pending_${emp.id_empleado}`,
        empleadoId: Number(emp.id_empleado),
        empleado: nombreCompleto,
        rol: emp.rol?.nombre || 'Empleado',
        estado: recibo
          ? recibo.estado === 'reemplazado'
            ? 'Reemplazado'
            : 'Subido'
          : 'No subido',
        mes: `${MESES_NOMBRES[mes - 1]}_${anio}`,
        periodo: `${MESES_NOMBRES[mes - 1]} ${anio}`,
        fileName: recibo?.nombre_original || null,
        fileUrl: recibo ? `/api/honorarios/descargar/${recibo.id}` : null,
        fileSize: null,
        fecha: recibo?.creado_en?.toISOString().slice(0, 10) || '',
        hora: recibo?.creado_en?.toISOString().slice(11, 16) || '',
        reciboId: recibo?.id.toString() || null,
        fotoPerfil: emp.url_foto_perfil,
      };
    });
  }

  async getReciboById(id: number) {
    return this.prisma.recibos_honorarios.findUnique({
      where: { id: BigInt(id) },
    });
  }

  async generarZip(ids: number[], mes: number, anio: number): Promise<Buffer> {
    let recibos;

    if (ids.length > 0) {
      recibos = await this.prisma.recibos_honorarios.findMany({
        where: { id: { in: ids.map(BigInt) } },
        take: MAX_ARCHIVE_FILES + 1,
      });
    } else {
      recibos = await this.prisma.recibos_honorarios.findMany({
        where: { mes, anio },
        take: MAX_ARCHIVE_FILES + 1,
      });
    }

    if (recibos.length > MAX_ARCHIVE_FILES) {
      throw new BadRequestException('La descarga supera el máximo de archivos permitido');
    }

    if (recibos.length === 0) {
      throw new BadRequestException('No hay recibos para descargar');
    }

    const zip = new AdmZip();
    let filesAdded = 0;

    let totalBytes = 0;
    for (const recibo of recibos) {
      if (!recibo.ruta_archivo) continue;

      const filePath = join(process.cwd(), recibo.ruta_archivo);
      if (existsSync(filePath)) {
        totalBytes += statSync(filePath).size;
        if (totalBytes > MAX_ARCHIVE_BYTES) {
          throw new BadRequestException('La descarga supera el tamaño máximo permitido');
        }
        const fileName = recibo.nombre_original || `recibo_${recibo.id}.pdf`;
        const fileContent = readFileSync(filePath);
        zip.addFile(fileName, fileContent);
        filesAdded++;
      }
    }

    if (filesAdded === 0) {
      throw new BadRequestException('No hay archivos físicos para comprimir');
    }

    return zip.toBuffer();
  }

  async eliminarRecibo(id: number) {
    const recibo = await this.prisma.recibos_honorarios.findUnique({
      where: { id: BigInt(id) },
    });

    if (!recibo) throw new NotFoundException('Recibo no encontrado');

    this.borrarArchivos(recibo.ruta_archivo, recibo.ruta_foto);

    await this.prisma.recibos_honorarios.delete({
      where: { id: BigInt(id) },
    });

    this.gateway.notificarReciboEliminado({
      id: id.toString(),
      empleadoId: Number(recibo.id_empleado),
      mes: recibo.mes,
      anio: recibo.anio,
      periodo: `${MESES_NOMBRES[recibo.mes - 1]} ${recibo.anio}`,
    });

    return { mensaje: 'Recibo eliminado correctamente' };
  }

  private borrarArchivos(rutaArchivo: string | null, rutaFoto: string | null) {
    if (rutaArchivo) {
      const p = join(process.cwd(), rutaArchivo);
      if (existsSync(p)) unlinkSync(p);
    }
    if (rutaFoto) {
      const p = join(process.cwd(), rutaFoto);
      if (existsSync(p)) unlinkSync(p);
    }
  }
}
