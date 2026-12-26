import { guardarNotificacion } from '../core/common/notificaciones';
import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../core/prisma/prisma.service';
import { existsSync, unlinkSync, readFileSync } from 'fs';
import { join } from 'path';
import AdmZip from 'adm-zip';
import { CreateFacturaDto } from './dto/create-factura.dto';
import { FacturasGateway } from './facturas.gateway';
import { MESES_NOMBRES } from '../core/common/utils/meses.util';

const mesKey = (d = new Date()) => `${MESES_NOMBRES[d.getMonth()]}_${d.getFullYear()}`;
const periodoDe = (key: string) => key.replace('_', ' ');
const formatFileSize = (b: number) =>
  b < 1024 * 1024
    ? `${Math.max(1, Math.round(b / 1024))} KB`
    : `${(b / (1024 * 1024)).toFixed(1)} MB`;

const mapRol = (
  nombre?: string | null,
): 'Empleado' | 'Practicante' | 'Supervisor' => {
  const r = (nombre ?? '').toLowerCase();
  if (r.includes('practic')) return 'Practicante';
  if (r.includes('super')) return 'Supervisor';
  return 'Empleado';
};

@Injectable()
export class FacturasService {
  constructor(
    private prisma: PrismaService,
    private gateway: FacturasGateway,
  ) {}

  private row(d: any, f: any, mes: string) {
    return {
      id: Number(d.id_empleado),
      clave: `${d.id_empleado}|${mes}`,
      trabajadorId: Number(d.id_empleado),
      empleado: `${d.nombres} ${d.apellidos}`,
      photo: d.url_foto_perfil ?? d.usuario_detalle?.url_foto_perfil ?? null,
      rol: mapRol(d.rol?.nombre),
      area: d.campana?.nombre ?? 'General',
      ruc: d.usuario?.usuario_identidad?.numero_documento ?? '—',
      estado: f ? (f.estado ?? 'Subida') : 'Pendiente',
      fecha: f?.fecha_subida
        ? new Date(f.fecha_subida).toISOString().slice(0, 16).replace('T', ' ')
        : '',
      periodo: periodoDe(mes),
      mes,
      subidoPor: f?.subido_por ?? 'Admin',
      fileName: f?.archivo_nombre ?? undefined,
      fileUrl: f?.archivo_ruta ?? null,
      fileType: f?.tipo_archivo ?? undefined,
      fileSize:
        f?.peso_bytes != null
          ? formatFileSize(Number(f.peso_bytes))
          : undefined,
      reemplazadaPorAdmin: f?.estado === 'Reemplazada',
    };
  }

  async planilla() {
    const detalles = await this.prisma.usuario_detalle.findMany({
      where: { usuario: { estado: 'activo' } },
      include: {
        rol: true,
        campana: true,
        usuario: { include: { usuario_identidad: true, factura_pago: true } },
      },
    });

    const rows: any[] = [];
    for (const d of detalles) {
      if ((d.rol?.nombre ?? '').toLowerCase().includes('admin')) continue;
      const facturas = d.usuario?.factura_pago ?? [];
      for (const f of facturas) rows.push(this.row(d, f, f.mes_facturacion));
      if (!facturas.some((f) => f.mes_facturacion === mesKey())) {
        rows.push(this.row(d, null, mesKey()));
      }
    }
    return rows;
  }

  async mia(empleadoId: string) {
    const f = await this.prisma.factura_pago.findFirst({
      where: { id_empleado: BigInt(empleadoId) },
      orderBy: { fecha_subida: 'desc' },
    });
    if (!f) return null;
    const d = await this.prisma.usuario_detalle.findUnique({
      where: { id_empleado: BigInt(empleadoId) },
      include: {
        rol: true,
        campana: true,
        usuario: { include: { usuario_identidad: true } },
      },
    });
    if (!d) return null;
    return this.row(d, f, f.mes_facturacion);
  }

  async subir(dto: CreateFacturaDto, archivo: any) {
    const idEmp = BigInt(dto.id_empleado);
    const mes = dto.mes_facturacion || mesKey();

    const previo = await this.prisma.factura_pago.findUnique({
      where: {
        id_empleado_mes_facturacion: {
          id_empleado: idEmp,
          mes_facturacion: mes,
        },
      },
    });
    if (previo?.archivo_ruta) {
      const old = join(process.cwd(), previo.archivo_ruta);
      if (existsSync(old)) unlinkSync(old);
    }

    const data = {
      id_empleado: idEmp,
      mes_facturacion: mes,
      periodo: dto.periodo || periodoDe(mes),
      estado: previo ? 'Reemplazada' : 'Subida',
      archivo_nombre: archivo.originalname as string,
      archivo_ruta: `/uploads/facturas/${archivo.filename}`,
      tipo_archivo: archivo.mimetype as string,
      peso_bytes: BigInt(archivo.size),
      fecha_subida: new Date(),
      subido_por: 'Admin',
    };

    const f = previo
      ? await this.prisma.factura_pago.update({
          where: { id: previo.id },
          data,
        })
      : await this.prisma.factura_pago.create({ data });

    await guardarNotificacion(this.prisma, [idEmp], {
      titulo: previo ? 'FACTURA REEMPLAZADA' : 'FACTURA SUBIDA',
      descripcion: previo
        ? `Se reemplazó tu factura de ${data.periodo}.`
        : `Se subió tu factura de ${data.periodo}.`,
      href: '/facturas',
    });

    this.gateway.notificar({
      action: previo ? 'REEMPLAZADA' : 'SUBIDA',
      idEmpleado: idEmp.toString(),
      periodo: data.periodo,
      fileName: data.archivo_nombre,
      message: previo
        ? `Se reemplazó tu factura de ${data.periodo}.`
        : `Se subió tu factura de ${data.periodo}.`,
    });

    return {
      id: Number(f.id),
      id_empleado: Number(idEmp),
      mes_facturacion: mes,
      periodo: data.periodo,
      estado: data.estado,
      archivo_nombre: data.archivo_nombre,
      archivo_ruta: data.archivo_ruta,
      tipo_archivo: data.tipo_archivo,
      peso_bytes: Number(archivo.size),
      fecha_subida: data.fecha_subida,
      subido_por: data.subido_por,
      reemplazada: !!previo,
    };
  }

  async eliminar(empleadoId: string, mes: string) {
    const f = await this.prisma.factura_pago.findUnique({
      where: {
        id_empleado_mes_facturacion: {
          id_empleado: BigInt(empleadoId),
          mes_facturacion: mes,
        },
      },
    });
    if (!f) throw new NotFoundException('Factura no encontrada');
    if (f.archivo_ruta) {
      const p = join(process.cwd(), f.archivo_ruta);
      if (existsSync(p)) unlinkSync(p);
    }
    await this.prisma.factura_pago.delete({ where: { id: f.id } });
    this.gateway.notificar({
      action: 'ELIMINADA',
      idEmpleado: empleadoId,
      periodo: periodoDe(mes),
    });
    return { success: true };
  }

  async generarZip(ids: number[], mes?: string): Promise<Buffer> {
    const where: any = { archivo_ruta: { not: null } };
    if (mes && mes !== 'todos') {
      where.mes_facturacion = mes;
    }
    if (ids.length > 0) {
      where.id_empleado = { in: ids.map((id) => BigInt(id)) };
    }

    const facturas = await this.prisma.factura_pago.findMany({ where });
    if (facturas.length === 0) {
      throw new BadRequestException('No hay facturas para descargar');
    }

    const zip = new AdmZip();
    let filesAdded = 0;
    for (const f of facturas) {
      if (!f.archivo_ruta) continue;
      const filePath = join(process.cwd(), f.archivo_ruta.replace(/^\//, ''));
      if (existsSync(filePath)) {
        const fileName = f.archivo_nombre || `factura_${f.id_empleado}.pdf`;
        zip.addFile(fileName, readFileSync(filePath));
        filesAdded++;
      }
    }

    if (filesAdded === 0) {
      throw new BadRequestException('No hay archivos físicos para comprimir');
    }

    return zip.toBuffer();
  }
}
