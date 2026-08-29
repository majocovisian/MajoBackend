import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  ReporteDiarioDto,
  ReporteMensualDto,
  ReporteVentasDto,
} from './dto/reportes.dto';
import * as ExcelJS from 'exceljs';

@Injectable()
export class ReportesService {
  constructor(private readonly prisma: PrismaService) {}

  private formatTime(date: Date): string {
    const h = String(date.getUTCHours()).padStart(2, '0');
    const m = String(date.getUTCMinutes()).padStart(2, '0');
    return `${h}:${m}`;
  }

  private formatDate(date: Date): string {
    const d = String(date.getUTCDate()).padStart(2, '0');
    const m = String(date.getUTCMonth() + 1).padStart(2, '0');
    const y = date.getUTCFullYear();
    return `${d}/${m}/${y}`;
  }

  private formatDateVenta(date: Date): string {
    return date.toLocaleDateString('es-PE', {
      timeZone: 'America/Lima',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  }

  private getMinutosPeru(date: Date): number {
    return date.getUTCHours() * 60 + date.getUTCMinutes();
  }

  private diffMinutos(inicio: Date, fin: Date): number {
    const inicioMin = this.getMinutosPeru(inicio);
    const finMin = this.getMinutosPeru(fin);
    return finMin - inicioMin;
  }

  async generarReporteDiario(dto: ReporteDiarioDto) {
    const fechaStr = dto.fecha || new Date().toISOString().split('T')[0];
    const [anioF, mesF, diaF] = fechaStr.split('-').map(Number);
    const inicioDia = new Date(Date.UTC(anioF, mesF - 1, diaF, 0, 0, 0, 0));
    const finDia = new Date(Date.UTC(anioF, mesF - 1, diaF, 23, 59, 59, 999));

    const whereUsuario: any = {
      usuario_detalle: {
        rol: {
          nombre: { not: 'Admin' },
        },
      },
    };
    if (dto.estado !== 'todos') {
      whereUsuario.estado = dto.estado;
    }

    const empleados = await this.prisma.usuario.findMany({
      where: whereUsuario,
      include: {
        usuario_detalle: {
          include: {
            horario: true,
          },
        },
      },
      orderBy: {
        usuario_detalle: { nombres: 'asc' },
      },
    });

    const empleadosIds = empleados.map((e) => e.id.toString());

    const registros = await this.prisma.horario_registro.findMany({
      where: {
        id_empleado: { in: empleadosIds as any },
        entrada: { gte: inicioDia, lte: finDia },
      },
      include: {
        usuario: {
          include: {
            usuario_detalle: {
              include: { horario: true },
            },
          },
        },
      },
    });

    const mapaRegistros = new Map(
      registros.map((r) => [r.id_empleado.toString(), r]),
    );

    const datosExcel = empleados.map((emp) => {
      const reg = mapaRegistros.get(emp.id.toString());
      const nombreCompleto =
        `${emp.usuario_detalle?.nombres || ''} ${emp.usuario_detalle?.apellidos || ''}`.trim();
      const horaEntradaHorario = emp.usuario_detalle?.horario?.hora_entrada;
      let llegoTarde = false;
      let breakCumplido = false;
      let almuerzoCumplido = false;

      if (reg && horaEntradaHorario) {
        const minutosLlegada = this.getMinutosPeru(reg.entrada);
        const minutosHorario = this.getMinutosPeru(horaEntradaHorario);
        llegoTarde = minutosLlegada > minutosHorario;

        if (reg.inicio_break && reg.fin_break) {
          const duracionBreak = this.diffMinutos(
            reg.inicio_break,
            reg.fin_break,
          );
          breakCumplido = duracionBreak <= 15;
        }

        if (reg.inicio_almuerzo && reg.fin_almuerzo) {
          const duracionAlmuerzo = this.diffMinutos(
            reg.inicio_almuerzo,
            reg.fin_almuerzo,
          );
          almuerzoCumplido = duracionAlmuerzo <= 45;
        }
      }

      return {
        empleado: nombreCompleto,
        fecha: reg ? this.formatDate(reg.entrada) : 'F',
        entrada: reg ? this.formatTime(reg.entrada) : 'F',
        inicioBreak:
          reg && reg.inicio_break ? this.formatTime(reg.inicio_break) : 'F',
        finBreak: reg && reg.fin_break ? this.formatTime(reg.fin_break) : 'F',
        inicioAlmuerzo:
          reg && reg.inicio_almuerzo
            ? this.formatTime(reg.inicio_almuerzo)
            : 'F',
        finAlmuerzo:
          reg && reg.fin_almuerzo ? this.formatTime(reg.fin_almuerzo) : 'F',
        salida: reg && reg.salida ? this.formatTime(reg.salida) : 'F',
        llegoTarde,
        breakCumplido,
        almuerzoCumplido,
      };
    });

    const nombreArchivo = `REPORTE_DIARIO_${fechaStr}.xlsx`;
    const buffer = await this.crearExcelAsistencia(datosExcel, nombreArchivo);
    return { buffer, nombreArchivo };
  }

  async generarReporteMensual(dto: ReporteMensualDto) {
    const inicioMes = new Date(Date.UTC(dto.anio, dto.mes - 1, 1, 0, 0, 0));
    const finMes = new Date(Date.UTC(dto.anio, dto.mes, 0, 23, 59, 59, 999));

    const whereUsuario: any = {
      usuario_detalle: {
        rol: {
          nombre: { not: 'Admin' },
        },
      },
    };
    if (dto.estado !== 'todos') {
      whereUsuario.estado = dto.estado;
    }

    const empleados = await this.prisma.usuario.findMany({
      where: whereUsuario,
      include: {
        usuario_detalle: {
          include: {
            horario: true,
          },
        },
      },
      orderBy: { usuario_detalle: { nombres: 'asc' } },
    });

    let empleadosFiltrados = empleados;
    if (dto.empleadosIds && dto.empleadosIds.length > 0) {
      empleadosFiltrados = empleados.filter((e) =>
        dto.empleadosIds!.includes(e.id.toString()),
      );
    }

    const empleadosIds = empleadosFiltrados.map((e) => e.id.toString());

    const registros = await this.prisma.horario_registro.findMany({
      where: {
        id_empleado: { in: empleadosIds as any },
        entrada: { gte: inicioMes, lte: finMes },
      },
      orderBy: [{ id_empleado: 'asc' }, { entrada: 'asc' }],
    });

    const datosAgrupados = new Map();
    empleadosFiltrados.forEach((emp) => {
      datosAgrupados.set(emp.id.toString(), {
        nombre:
          `${emp.usuario_detalle?.nombres || ''} ${emp.usuario_detalle?.apellidos || ''}`.trim(),
        horaEntradaHorario: emp.usuario_detalle?.horario?.hora_entrada,
        registros: [],
      });
    });

    registros.forEach((reg) => {
      const empId = reg.id_empleado.toString();
      if (datosAgrupados.has(empId)) {
        datosAgrupados.get(empId).registros.push(reg);
      }
    });

    const datosExcel: any[] = [];
    let nombreArchivo = '';
    const mesStr = String(dto.mes).padStart(2, '0');

    datosAgrupados.forEach((data, empId) => {
      const nombreLimpio = data.nombre.replace(/\s+/g, '').toUpperCase();
      if (empleadosFiltrados.length === 1) {
        nombreArchivo = `REPORTE_MENSUAL_${nombreLimpio}_${mesStr}_${dto.anio}.xlsx`;
      } else {
        nombreArchivo = `REPORTE_MENSUAL_${mesStr}_${dto.anio}.xlsx`;
      }

      if (data.registros.length === 0) {
        datosExcel.push({
          empleado: data.nombre,
          fecha: 'F',
          entrada: 'F',
          inicioBreak: 'F',
          finBreak: 'F',
          inicioAlmuerzo: 'F',
          finAlmuerzo: 'F',
          salida: 'F',
          llegoTarde: false,
          breakCumplido: true,
          almuerzoCumplido: true,
        });
      } else {
        data.registros.forEach((reg) => {
          let llegoTarde = false;
          let breakCumplido = false;
          let almuerzoCumplido = false;

          if (data.horaEntradaHorario) {
            const minutosLlegada = this.getMinutosPeru(reg.entrada);
            const minutosHorario = this.getMinutosPeru(data.horaEntradaHorario);
            llegoTarde = minutosLlegada > minutosHorario;

            if (reg.inicio_break && reg.fin_break) {
              const duracionBreak = this.diffMinutos(
                reg.inicio_break,
                reg.fin_break,
              );
              breakCumplido = duracionBreak <= 15;
            }

            if (reg.inicio_almuerzo && reg.fin_almuerzo) {
              const duracionAlmuerzo = this.diffMinutos(
                reg.inicio_almuerzo,
                reg.fin_almuerzo,
              );
              almuerzoCumplido = duracionAlmuerzo <= 45;
            }
          }

          datosExcel.push({
            empleado: data.nombre,
            fecha: this.formatDate(reg.entrada),
            entrada: this.formatTime(reg.entrada),
            inicioBreak: reg.inicio_break
              ? this.formatTime(reg.inicio_break)
              : 'F',
            finBreak: reg.fin_break ? this.formatTime(reg.fin_break) : 'F',
            inicioAlmuerzo: reg.inicio_almuerzo
              ? this.formatTime(reg.inicio_almuerzo)
              : 'F',
            finAlmuerzo: reg.fin_almuerzo
              ? this.formatTime(reg.fin_almuerzo)
              : 'F',
            salida: reg.salida ? this.formatTime(reg.salida) : 'F',
            llegoTarde,
            breakCumplido,
            almuerzoCumplido,
          });
        });
      }
    });

    const buffer = await this.crearExcelAsistencia(datosExcel, nombreArchivo);
    return { buffer, nombreArchivo };
  }

  async generarReporteVentas(dto: ReporteVentasDto) {
    let inicio: Date, fin: Date;
    let sufijoFecha: string;

    if (dto.tipoPeriodo === 'dia') {
      inicio = new Date(dto.fecha + 'T05:00:00.000Z');
      fin = new Date(dto.fecha + 'T04:59:59.999Z');
      fin.setDate(fin.getDate() + 1);
      sufijoFecha = dto.fecha;
    } else {
      const [anio, mes] = dto.fecha.split('-');
      inicio = new Date(
        Date.UTC(parseInt(anio), parseInt(mes) - 1, 1, 5, 0, 0),
      );
      fin = new Date(
        Date.UTC(parseInt(anio), parseInt(mes), 0, 4, 59, 59, 999),
      );
      sufijoFecha = `${mes}_${anio}`;
    }

    const asesoresNoAdmin = await this.prisma.usuario.findMany({
      where: {
        usuario_detalle: {
          rol: {
            nombre: { not: 'Admin' },
          },
        },
      },
      select: { id: true },
    });
    const idsNoAdmin = asesoresNoAdmin.map((a) => a.id.toString());

    const where: any = {
      fecha_venta: { gte: inicio, lte: fin },
      id_asesor: { in: idsNoAdmin as any },
    };

    if (dto.empleadosIds && dto.empleadosIds.length > 0) {
      const idsInterseccion = dto.empleadosIds.filter((id) =>
        idsNoAdmin.includes(id),
      );
      where.id_asesor = { in: idsInterseccion as any };
    }

    const ventas = await this.prisma.comision_venta.findMany({
      where,
      include: {
        usuario: { include: { usuario_detalle: true } },
        campana: true,
      },
      orderBy: [{ id_asesor: 'asc' }, { fecha_venta: 'desc' }],
    });

    const datosExcel = ventas.map((v) => ({
      empleado:
        `${v.usuario.usuario_detalle?.nombres || ''} ${v.usuario.usuario_detalle?.apellidos || ''}`
          .trim()
          .toUpperCase(),
      fechaVenta: this.formatDateVenta(v.fecha_venta!),
      cliente: (v.nombre_cliente || '').toUpperCase(),
      dni: v.dni_cliente || 'N/A',
      campana: (v.campana?.nombre || 'N/A').toUpperCase(),
      estado: (v.estado || 'N/A').replace(/_/g, ' ').toUpperCase(),
    }));

    let nombreArchivo = '';
    const tipoReporte = dto.tipoPeriodo === 'mes' ? 'MENSUAL' : 'DIARIO';

    if (
      dto.empleadosIds &&
      dto.empleadosIds.length === 1 &&
      ventas.length > 0
    ) {
      const emp = ventas[0]?.usuario;
      const nombreLimpio =
        `${emp.usuario_detalle?.nombres || ''} ${emp.usuario_detalle?.apellidos || ''}`
          .replace(/\s+/g, '')
          .toUpperCase();
      nombreArchivo = `REPORTE_VENTA_${tipoReporte}_${nombreLimpio}_${sufijoFecha}.xlsx`;
    } else {
      nombreArchivo = `REPORTE_VENTA_${tipoReporte}_${sufijoFecha}.xlsx`;
    }

    const buffer = await this.crearExcelVentas(datosExcel, nombreArchivo);
    return { buffer, nombreArchivo };
  }

  private async crearExcelAsistencia(
    datos: any[],
    nombreArchivo: string,
  ): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Reporte');

    worksheet.columns = [
      { header: 'EMPLEADO', key: 'empleado', width: 35 },
      { header: 'FECHA', key: 'fecha', width: 12 },
      { header: 'ENTRADA', key: 'entrada', width: 12 },
      { header: 'INICIO BREAK', key: 'inicioBreak', width: 15 },
      { header: 'FIN BREAK', key: 'finBreak', width: 15 },
      { header: 'INICIO ALMUERZO', key: 'inicioAlmuerzo', width: 15 },
      { header: 'FIN ALMUERZO', key: 'finAlmuerzo', width: 15 },
      { header: 'SALIDA', key: 'salida', width: 12 },
    ];

    worksheet.getRow(1).font = {
      bold: true,
      color: { argb: 'FFFFFFFF' },
      size: 11,
    };
    worksheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E3A8A' },
    };
    worksheet.getRow(1).alignment = {
      vertical: 'middle',
      horizontal: 'center',
    };

    const coloresBase = [
      'FF6B7280',
      'FF3B82F6',
      'FF10B981',
      'FF10B981',
      'FF10B981',
      'FF10B981',
      'FF10B981',
      'FF10B981',
    ];
    const COLOR_ROJO_TARDANZA = 'FFFF6B6B';

    datos.forEach((row) => {
      const excelRow = worksheet.addRow(row);
      excelRow.eachCell((cell, colNumber) => {
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFE5E7EB' } },
          bottom: { style: 'thin', color: { argb: 'FFE5E7EB' } },
          left: { style: 'thin', color: { argb: 'FFE5E7EB' } },
          right: { style: 'thin', color: { argb: 'FFE5E7EB' } },
        };

        let colorFondo = coloresBase[colNumber - 1];
        let esNegrita = false;

        if (colNumber === 3) {
          if (row.llegoTarde) {
            colorFondo = COLOR_ROJO_TARDANZA;
            esNegrita = true;
          }
        } else if (colNumber === 5) {
          if (!row.breakCumplido && row.inicioBreak !== 'F') {
            colorFondo = COLOR_ROJO_TARDANZA;
            esNegrita = true;
          }
        } else if (colNumber === 7) {
          if (!row.almuerzoCumplido && row.inicioAlmuerzo !== 'F') {
            colorFondo = COLOR_ROJO_TARDANZA;
            esNegrita = true;
          }
        }

        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: colorFondo },
        };
        cell.font = {
          color: { argb: 'FFFFFFFF' },
          bold: esNegrita,
          size: 10,
        };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };

        if (cell.value === 'F') {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFE2E4E8' },
          };
          cell.font = { color: { argb: 'FF6B7280' }, italic: true, size: 10 };
        }
      });
    });

    const buffer = await workbook.xlsx.writeBuffer();
    return Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  }

  private async crearExcelVentas(
    datos: any[],
    nombreArchivo: string,
  ): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Ventas');

    worksheet.columns = [
      { header: 'EMPLEADO', key: 'empleado', width: 35 },
      { header: 'FECHA DE VENTA', key: 'fechaVenta', width: 15 },
      { header: 'CLIENTE', key: 'cliente', width: 30 },
      { header: 'DNI', key: 'dni', width: 15 },
      { header: 'CAMPAÑA', key: 'campana', width: 25 },
      { header: 'ESTADO', key: 'estado', width: 20 },
    ];

    worksheet.getRow(1).font = {
      bold: true,
      color: { argb: 'FFFFFFFF' },
      size: 11,
    };
    worksheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E3A8A' },
    };
    worksheet.getRow(1).alignment = {
      vertical: 'middle',
      horizontal: 'center',
    };

    const coloresColumnas = [
      'FF6B7280',
      'FF3B82F6',
      'FF10B981',
      'FF0EA5E9',
      'FFF59E0B',
      'FF1E3A8A',
    ];

    const colorEstado: Record<string, string> = {
      FIRMADO: 'FFF59E0B',
      'CIERRE COMPLETO': 'FF10B981',
      CANCELADA: 'FFEF4444',
    };

    datos.forEach((row) => {
      const excelRow = worksheet.addRow(row);
      excelRow.eachCell((cell, colNumber) => {
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFE5E7EB' } },
          bottom: { style: 'thin', color: { argb: 'FFE5E7EB' } },
          left: { style: 'thin', color: { argb: 'FFE5E7EB' } },
          right: { style: 'thin', color: { argb: 'FFE5E7EB' } },
        };

        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: coloresColumnas[colNumber - 1] },
        };
        cell.font = { color: { argb: 'FFFFFFFF' }, size: 10 };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };

        if (colNumber === 6) {
          const estadoValue = (cell.value as string)?.toUpperCase() || '';
          if (colorEstado[estadoValue]) {
            cell.fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: colorEstado[estadoValue] },
            };
            cell.font = { color: { argb: 'FFFFFFFF' }, bold: true, size: 10 };
          }
        }
      });
    });

    const buffer = await workbook.xlsx.writeBuffer();
    return Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  }
}
