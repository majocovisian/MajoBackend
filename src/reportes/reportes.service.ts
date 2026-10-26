import { EstadisticasService } from '../estadisticas/estadisticas.service';
import {
  Injectable,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  ReporteDiarioDto,
  ReporteMensualDto,
  ReportePracticantesDto,
  ReporteVentasDto,
} from './dto/reportes.dto';
import * as ExcelJS from 'exceljs';
import {
  CUOTA_MES_MIN,
  calcularArrastreMin,
} from '../practicante/horas-arrastre.util';

@Injectable()
export class ReportesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly estadisticas: EstadisticasService,
  ) {}

  /**
   * Alcance de exportación según el rol:
   *  - admin → null (sin restricción)
   *  - supervisor → solo los empleados de su equipo (y de los grupos fusionados
   *    que incluyan su equipo)
   *  - cualquier otro rol → sin acceso
   */
  async empleadosPermitidos(user: {
    id: number | string;
    rol: string;
  }): Promise<string[] | null> {
    const rol = (user.rol ?? '').toLowerCase().trim();
    if (rol === 'admin') return null;
    if (rol !== 'supervisor') throw new ForbiddenException('Sin acceso a reportes');

    const supervisorId = BigInt(user.id);
    const equipos = await this.prisma.equipo.findMany({
      where: { supervisor_id: supervisorId },
      select: { id: true },
    });
    const equipoIds = equipos.map((e) => e.id);
    if (!equipoIds.length) return [];

    const ids = new Set<string>();
    const miembros = await this.prisma.equipo_miembro.findMany({
      where: { id_equipo: { in: equipoIds } },
      select: { id_empleado: true },
    });
    miembros.forEach((m) => ids.add(m.id_empleado.toString()));

    const misGrupos = await this.prisma.grupo_fusionado_equipo.findMany({
      where: { id_equipo: { in: equipoIds } },
      select: { id_grupo: true },
    });
    if (misGrupos.length) {
      const filas = await this.prisma.grupo_fusionado_equipo.findMany({
        where: { id_grupo: { in: misGrupos.map((g) => g.id_grupo) } },
        select: { empleado_ids: true, id_equipo: true },
      });
      const otrosEquipos = filas.map((f) => f.id_equipo);
      const otrosMiembros = await this.prisma.equipo_miembro.findMany({
        where: { id_equipo: { in: otrosEquipos } },
        select: { id_empleado: true },
      });
      otrosMiembros.forEach((m) => ids.add(m.id_empleado.toString()));
      filas.forEach((f) => {
        if (Array.isArray(f.empleado_ids))
          (f.empleado_ids as unknown[]).forEach((x) => ids.add(String(x)));
      });
    }
    return Array.from(ids);
  }

  // Reportes de empleados: el supervisor solo ve sus empleados (sin practicantes).
  private soloPermitidos(where: any, permitidos?: string[] | null) {
    if (permitidos == null) return;
    where.id = { in: permitidos.map((id) => BigInt(id)) };
    where.AND = [
      ...(where.AND ?? []),
      { NOT: { usuario_detalle: { rol: { nombre: 'Practicante' } } } },
    ];
  }

  // true si alguno de los ids permitidos es practicante (null = admin, todos)
  async tienePracticantes(permitidos: string[] | null): Promise<boolean> {
    if (permitidos == null) return true;
    if (!permitidos.length) return false;
    const total = await this.prisma.usuario.count({
      where: {
        id: { in: permitidos.map((id) => BigInt(id)) },
        usuario_detalle: { rol: { nombre: 'Practicante' } },
      },
    });
    return total > 0;
  }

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

  /* ── Helpers practicante ── */
  private pFechaKey(d: Date): string {
    return d.toISOString().slice(0, 10);
  }
  private pMinEntre(a: Date, b: Date): number {
    return Math.max(0, Math.floor((b.getTime() - a.getTime()) / 60000));
  }
  private pFmtHoras(min: number): string {
    const m = Math.max(0, Math.floor(min));
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  }
  private pEsLaborable(fechaKey: string): boolean {
    const day = new Date(`${fechaKey}T00:00:00Z`).getUTCDay();
    return day >= 1 && day <= 5;
  }

  async generarReporteDiario(
    dto: ReporteDiarioDto,
    permitidos?: string[] | null,
  ) {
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
    this.soloPermitidos(whereUsuario, permitidos);

    const empleados = await this.prisma.usuario.findMany({
      where: whereUsuario,
      include: {
        usuario_detalle: {
          include: {
            horario: { include: { horario_dias: true } },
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
    // "Llegó tarde" lo decide Estadísticas (fuente única de verdad).
    const estadosDia = await this.estadisticas.evaluarRango(
      empleados.map((e) => e.id),
      fechaStr,
      fechaStr,
    );

    const datosExcel = empleados.map((emp) => {
      const reg = mapaRegistros.get(emp.id.toString());
      const nombreCompleto =
        `${emp.usuario_detalle?.nombres || ''} ${emp.usuario_detalle?.apellidos || ''}`.trim();
      const estadoDelDia = estadosDia.get(emp.id.toString())?.get(fechaStr);
      let llegoTarde = false;
      let breakCumplido = false;
      let almuerzoCumplido = false;

      if (reg) {
        llegoTarde = (estadoDelDia?.tardanzaMinutos ?? 0) > 0;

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
          almuerzoCumplido = duracionAlmuerzo <= 40;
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

  async generarReporteMensual(
    dto: ReporteMensualDto,
    permitidos?: string[] | null,
  ) {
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
    this.soloPermitidos(whereUsuario, permitidos);

    const empleados = await this.prisma.usuario.findMany({
      where: whereUsuario,
      include: {
        usuario_detalle: {
          include: {
            horario: { include: { horario_dias: true } },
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

    // "Llegó tarde" lo decide Estadísticas (fuente única de verdad).
    const ultimoDiaMes = new Date(Date.UTC(dto.anio, dto.mes, 0)).getUTCDate();
    const mesKey = `${dto.anio}-${String(dto.mes).padStart(2, '0')}`;
    const estadosMes = await this.estadisticas.evaluarRango(
      empleadosFiltrados.map((e) => e.id),
      `${mesKey}-01`,
      `${mesKey}-${String(ultimoDiaMes).padStart(2, '0')}`,
    );
    const datosAgrupados = new Map();
    empleadosFiltrados.forEach((emp) => {
      datosAgrupados.set(emp.id.toString(), {
        nombre:
          `${emp.usuario_detalle?.nombres || ''} ${emp.usuario_detalle?.apellidos || ''}`.trim(),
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

          {
            const diaKey = new Date(reg.entrada).toISOString().slice(0, 10);
            llegoTarde =
              (estadosMes.get(empId)?.get(diaKey)?.tardanzaMinutos ?? 0) > 0;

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
              almuerzoCumplido = duracionAlmuerzo <= 40;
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

  async generarReporteVentas(
    dto: ReporteVentasDto,
    permitidos?: string[] | null,
  ) {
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

    const whereAsesores: any = {
      usuario_detalle: {
        rol: {
          nombre: { not: 'Admin' },
        },
      },
    };
    this.soloPermitidos(whereAsesores, permitidos);
    const asesoresNoAdmin = await this.prisma.usuario.findMany({
      where: whereAsesores,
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

  private async crearExcelPracticantes(
    detalle: any[],
    resumen: any[],
    nombreArchivo: string,
    dto: ReportePracticantesDto,
  ): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();

    const estilo = (ws: ExcelJS.Worksheet, cols: any[]) => {
      ws.columns = cols;
      ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
      ws.getRow(1).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF1E3A8A' },
      };
      ws.getRow(1).alignment = { vertical: 'middle', horizontal: 'center' };
    };
    const bordear = (ws: ExcelJS.Worksheet) => {
      ws.eachRow((row, rn) => {
        if (rn === 1) return;
        row.eachCell((cell) => {
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFE5E7EB' } },
            bottom: { style: 'thin', color: { argb: 'FFE5E7EB' } },
            left: { style: 'thin', color: { argb: 'FFE5E7EB' } },
            right: { style: 'thin', color: { argb: 'FFE5E7EB' } },
          };
          cell.alignment = { vertical: 'middle', horizontal: 'center' };
        });
      });
    };

    const wsRes = workbook.addWorksheet('Resumen Mensual');
    estilo(wsRes, [
      { header: 'PRACTICANTE', key: 'empleado', width: 35 },
      { header: 'ASISTENCIAS', key: 'asistencias', width: 13 },
      { header: 'AUSENCIAS', key: 'ausencias', width: 11 },
      { header: 'TOTAL HORAS MES', key: 'total', width: 16 },
      { header: 'HORAS DEBIDAS', key: 'debidas', width: 14 },
      { header: 'HORAS EXTRAS', key: 'extras', width: 13 },
      { header: 'HORAS BREAK', key: 'break', width: 12 },
      { header: 'HORAS ALMUERZO', key: 'almuerzo', width: 15 },
      { header: 'HORAS BAÑO', key: 'bano', width: 11 },
    ]);
    resumen.forEach((r) => wsRes.addRow(r));
    bordear(wsRes);

    const wsDet = workbook.addWorksheet('Detalle Diario');
    estilo(wsDet, [
      { header: 'PRACTICANTE', key: 'empleado', width: 35 },
      { header: 'FECHA', key: 'fecha', width: 12 },
      { header: 'ESTADO', key: 'estado', width: 11 },
      { header: 'ENTRADA', key: 'entrada', width: 10 },
      { header: 'SALIDA', key: 'salida', width: 10 },
      { header: 'BREAK', key: 'break', width: 9 },
      { header: 'ALMUERZO', key: 'almuerzo', width: 10 },
      { header: 'BAÑO', key: 'bano', width: 9 },
      { header: 'HORAS TRAB.', key: 'trabajado', width: 12 },
      { header: 'DEBIDAS (MES)', key: 'debidas', width: 13 },
      { header: 'EXTRAS (MES)', key: 'extras', width: 12 },
      { header: 'ASIST.', key: 'asistencias', width: 8 },
      { header: 'AUSEN.', key: 'ausencias', width: 8 },
    ]);
    detalle.forEach((r) => {
      const row = wsDet.addRow(r);
      if (r.estado === 'AUSENCIA') {
        row.eachCell((c) => {
          c.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFFFF3E0' },
          };
        });
      } else if (r.estado === 'ASISTIÓ') {
        row.eachCell((c) => {
          c.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFE8F5E9' },
          };
        });
      }
    });
    bordear(wsDet);

    const buffer = await workbook.xlsx.writeBuffer();
    return Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  }

  async generarReportePracticantes(
    dto: ReportePracticantesDto,
    permitidos?: string[] | null,
  ) {
    const inicioMes = new Date(Date.UTC(dto.anio, dto.mes - 1, 1, 0, 0, 0));
    const finMes = new Date(Date.UTC(dto.anio, dto.mes, 0, 23, 59, 59, 999));
    const diasMes = new Date(Date.UTC(dto.anio, dto.mes, 0)).getUTCDate();
    const hoyKey = this.pFechaKey(new Date());
    const nombreArchivo = `REPORTE_PRACTICANTES_${String(dto.mes).padStart(2, '0')}_${dto.anio}.xlsx`;

    const idsPedidos = (dto.empleadosIds ?? [])
      .map((id) => {
        try {
          return BigInt(id);
        } catch {
          return null;
        }
      })
      .filter((x): x is bigint => x !== null);

    const whereProp: any = {
      usuario_detalle: { rol: { nombre: 'Practicante' } },
      ...(idsPedidos.length ? { id: { in: idsPedidos } } : {}),
    };
    if (permitidos != null) {
      const permitidosBig = permitidos.map((id) => BigInt(id));
      whereProp.id = {
        in: idsPedidos.length
          ? idsPedidos.filter((id) => permitidosBig.includes(id))
          : permitidosBig,
      };
    }
    const practicantes = await this.prisma.usuario.findMany({
      where: whereProp,
      select: {
        id: true,
        usuario_detalle: { select: { nombres: true, apellidos: true } },
      },
      orderBy: { usuario_detalle: { nombres: 'asc' } },
    });

    if (!practicantes.length) {
      return {
        buffer: await this.crearExcelPracticantes([], [], nombreArchivo, dto),
        nombreArchivo,
      };
    }

    const asistencias =
      await this.prisma.practicante_asistencia_diaria.findMany({
        where: {
          id_empleado: { in: practicantes.map((p) => p.id) },
          fecha: { gte: inicioMes, lte: finMes },
        },
        select: {
          id_empleado: true,
          fecha: true,
          hora_entrada: true,
          hora_salida: true,
          minutos_trabajados: true,
          inicio_break: true,
          fin_break: true,
          inicio_almuerzo: true,
          fin_almuerzo: true,
          tiempo_bano_seg: true,
          estado: true,
        },
        orderBy: [{ id_empleado: 'asc' }, { fecha: 'asc' }],
      });

    const mesKeyReporte = `${dto.anio}-${String(dto.mes).padStart(2, '0')}`;
    const previos = await this.prisma.practicante_asistencia_diaria.findMany({
      where: {
        id_empleado: { in: practicantes.map((p) => p.id) },
        fecha: { lt: inicioMes },
      },
      select: { id_empleado: true, fecha: true, minutos_trabajados: true },
    });
    const previosPorEmp = new Map<string, typeof previos>();
    for (const r of previos) {
      const k = r.id_empleado.toString();
      if (!previosPorEmp.has(k)) previosPorEmp.set(k, []);
      previosPorEmp.get(k)!.push(r);
    }

    const mapaAsistencia = new Map<string, any>();
    for (const a of asistencias) {
      const key = `${a.id_empleado}|${this.pFechaKey(a.fecha)}`;
      mapaAsistencia.set(key, a);
    }

    const detalle: any[] = [];
    const resumen: any[] = [];

    for (const p of practicantes) {
      const nombre =
        `${p.usuario_detalle?.nombres ?? ''} ${p.usuario_detalle?.apellidos ?? ''}`
          .trim()
          .toUpperCase();

      let tTrab = 0,
        tBrk = 0,
        tAlm = 0,
        tBano = 0,
        asistenciasCount = 0,
        ausencias = 0;
      const filas: any[] = [];

      for (let dia = 1; dia <= diasMes; dia++) {
        const fechaKey = `${dto.anio}-${String(dto.mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
        const reg = mapaAsistencia.get(`${p.id}|${fechaKey}`);

        let entrada = 'F',
          salida = 'F',
          trab = 0,
          brk = 0,
          alm = 0,
          bano = 0;
        let estado = 'AUSENCIA';

        if (reg) {
          asistenciasCount++;
          estado =
            reg.estado === 'finalizado' || reg.hora_salida
              ? 'ASISTIÓ'
              : 'EN CURSO';

          entrada = reg.hora_entrada ? this.formatTime(reg.hora_entrada) : 'F';
          salida = reg.hora_salida
            ? this.formatTime(reg.hora_salida)
            : 'EN CURSO';

          trab = reg.minutos_trabajados ?? 0;
          brk =
            reg.inicio_break && reg.fin_break
              ? this.pMinEntre(reg.inicio_break, reg.fin_break)
              : 0;
          alm =
            reg.inicio_almuerzo && reg.fin_almuerzo
              ? this.pMinEntre(reg.inicio_almuerzo, reg.fin_almuerzo)
              : 0;
          bano = reg.tiempo_bano_seg ?? 0;
        } else if (fechaKey === hoyKey) {
          estado = 'HOY';
        } else if (fechaKey > hoyKey || !this.pEsLaborable(fechaKey)) {
          estado = '—';
        } else {
          ausencias++;
        }

        tTrab += trab;
        tBrk += brk;
        tAlm += alm;
        tBano += bano;
        filas.push({ fechaKey, entrada, salida, brk, alm, bano, trab, estado });
      }

      const cuotaMes =
        CUOTA_MES_MIN +
        calcularArrastreMin(
          previosPorEmp.get(p.id.toString()) ?? [],
          mesKeyReporte,
        );
      const debidas = Math.max(0, cuotaMes - tTrab);
      const extras = Math.max(0, tTrab - cuotaMes);

      for (const f of filas) {
        detalle.push({
          empleado: nombre,
          fecha: f.fechaKey,
          estado: f.estado,
          entrada: f.entrada,
          salida: f.salida,
          break: this.pFmtHoras(f.brk),
          almuerzo: this.pFmtHoras(f.alm),
          bano: this.pFmtHoras(Math.floor(f.bano / 60)),
          trabajado: this.pFmtHoras(f.trab),
          debidas: this.pFmtHoras(debidas),
          extras: this.pFmtHoras(extras),
          asistencias: asistenciasCount,
          ausencias,
        });
      }

      resumen.push({
        empleado: nombre,
        asistencias: asistenciasCount,
        ausencias,
        total: this.pFmtHoras(tTrab),
        debidas: this.pFmtHoras(debidas),
        extras: this.pFmtHoras(extras),
        break: this.pFmtHoras(tBrk),
        almuerzo: this.pFmtHoras(tAlm),
        bano: this.pFmtHoras(Math.floor(tBano / 60)),
      });
    }

    return {
      buffer: await this.crearExcelPracticantes(
        detalle,
        resumen,
        nombreArchivo,
        dto,
      ),
      nombreArchivo,
    };
  }
}
