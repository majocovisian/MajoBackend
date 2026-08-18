// src/banos/banos.service.ts
import {
  Inject,
  Injectable,
  NotFoundException,
  BadRequestException,
  forwardRef,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { BanoGateway } from './bano.gateway';
import { EstadisticasGateway } from '../estadisticas/estadisticas.gateway';
import { CrearBanoDto } from './dto/crear-bano.dto';
import { EditarBanoDto } from './dto/editar-bano.dto';

// ✅ CONVENCIÓN DEL SISTEMA: hora de pared guardada como UTC.
//    TODAS las fechas se truncan en vista UTC (getUTC*), SIN .tz('America/Lima').
//    (Antes, marcas entre 00:00–04:59 caían al día anterior y el mes las
//     asignaba mal porque estadísticas lee bano_diario en UTC.)
@Injectable()
export class BanosService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(forwardRef(() => BanoGateway))
    private readonly gateway: BanoGateway,
    // ✅ NUEVO: puente al panel de estadísticas (T. BAÑO en vivo)
    private readonly estadisticasGateway: EstadisticasGateway,
  ) {}

  // ===== CONFIGURACIÓN (cache 60s, nada quemado) =====
  private configCache: { data: Record<string, number>; exp: number } | null =
    null;

  async getConfig(): Promise<Record<string, number>> {
    const now = Date.now();
    if (this.configCache && this.configCache.exp > now)
      return this.configCache.data;
    const rows = await this.prisma.configuracion.findMany();
    const data: Record<string, number> = {};
    for (const r of rows) {
      const v = Number(r.valor);
      if (!Number.isNaN(v)) data[r.clave] = v;
    }
    this.configCache = { data, exp: now + 60_000 };
    return data;
  }

  invalidarConfigCache() {
    this.configCache = null;
  }

  // ✅ Límite diario de baño desde configuracion (default 20)
  private async getLimiteDiario(): Promise<number> {
    const config = await this.getConfig();
    return config['bano_maximo_minutos'] ?? 20;
  }

  // ===== TIEMPO REAL: un solo emisor (el service) =====
  private emitir(tipo: string, payload: any) {
    try {
      this.gateway?.server?.emit('bano:actualizado', {
        tipo,
        ...payload,
        timestamp: new Date().toISOString(),
      });
    } catch (e) {
      console.error('[Banos] fallo emit socket:', e);
    }
  }

  // ✅ PUENTE: cuando se cierra un turno (escribe bano_diario), el panel de
  //    estadísticas refresca T. BAÑO sin F5.
  private notificarEstadisticas(idEmpleado: bigint) {
    try {
      this.estadisticasGateway?.notificarRegistro('actualizado', {
        id_empleado: idEmpleado.toString(),
        tipo: 'bano',
      });
    } catch (e) {
      console.error('[Banos] fallo puente estadisticas:', e);
    }
  }

  // ─── Helpers ─────────────────────────────────────────────
  // ✅ FIX: truncado de fecha en vista UTC (coincide con estadísticas)
  private soloFecha(date: Date): Date {
    return new Date(
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
    );
  }

  private serializar(obj: any): any {
    if (obj === null || obj === undefined) return obj;
    if (typeof obj === 'bigint') return obj.toString();
    if (obj instanceof Date) return obj.toISOString();
    if (Array.isArray(obj)) return obj.map((i) => this.serializar(i));
    if (typeof obj === 'object') {
      return Object.keys(obj).reduce((acc, key) => {
        acc[key] = this.serializar(obj[key]);
        return acc;
      }, {} as any);
    }
    return obj;
  }

  private minutosAHHMM(minutos: number): string {
    const h = Math.floor(minutos / 60)
      .toString()
      .padStart(2, '0');
    const m = (minutos % 60).toString().padStart(2, '0');
    return `${h}:${m}`;
  }

  // ─── 1. CREAR BAÑO ───────────────────────────────────────
  async crearBano(dto: CrearBanoDto, archivo: Express.Multer.File | undefined) {
    const existe = await this.prisma.bano.findUnique({
      where: { nombre: dto.nombre },
    });
    if (existe) {
      throw new BadRequestException('Ya existe un baño con ese nombre');
    }
    const bano = await this.prisma.bano.create({
      data: {
        nombre: dto.nombre,
        piso: dto.piso,
        estado: dto.estado ?? 'disponible',
        url_imagen: archivo ? `/uploads/banos/${archivo.filename}` : null,
      },
    });
    this.emitir('bano_creado', { bano: this.serializar(bano) });
    return this.serializar(bano);
  }

  // ─── 2. EDITAR BAÑO ──────────────────────────────────────
  async editarBano(
    id: bigint,
    dto: EditarBanoDto,
    archivo: Express.Multer.File | undefined,
  ) {
    const bano = await this.prisma.bano.findUnique({ where: { id } });
    if (!bano) throw new NotFoundException('Baño no encontrado');
    if (dto.nombre && dto.nombre !== bano.nombre) {
      const existe = await this.prisma.bano.findUnique({
        where: { nombre: dto.nombre },
      });
      if (existe) {
        throw new BadRequestException('Ya existe un baño con ese nombre');
      }
    }
    const actualizado = await this.prisma.bano.update({
      where: { id },
      data: {
        ...(dto.nombre && { nombre: dto.nombre }),
        ...(dto.piso && { piso: dto.piso }),
        ...(dto.estado && { estado: dto.estado }),
        ...(archivo && {
          url_imagen: `/uploads/banos/${archivo.filename}`,
        }),
      },
    });
    // ✅ Mantenimiento/disponible se ve en vivo en todos los paneles
    this.emitir('estado_cambiado', { bano: this.serializar(actualizado) });
    return this.serializar(actualizado);
  }

  // ─── 3. ELIMINAR BAÑO ────────────────────────────────────
  async eliminarBano(id: bigint) {
    const bano = await this.prisma.bano.findUnique({ where: { id } });
    if (!bano) throw new NotFoundException('Baño no encontrado');
    const turnoActivo = await this.prisma.bano_turno.findFirst({
      where: { id_bano: id, hora_fin: null },
    });
    if (turnoActivo) {
      throw new BadRequestException(
        'No se puede eliminar un baño que está ocupado',
      );
    }
    await this.prisma.bano.delete({ where: { id } });
    this.emitir('bano_eliminado', { id: id.toString() });
    return { eliminado: true, id: id.toString() };
  }

  // ─── 4. LISTAR BAÑOS (con usuario ocupante) ──────────────
  async listarBanos() {
    const banos = await this.prisma.bano.findMany({
      include: {
        bano_turno: {
          where: { hora_fin: null },
          include: {
            usuario: {
              include: {
                usuario_detalle: {
                  select: { nombres: true, apellidos: true },
                },
              },
            },
          },
          take: 1,
        },
      },
      orderBy: { piso: 'asc' },
    });
    const resultado = banos.map((b) => ({
      ...b,
      ocupado_por:
        b.bano_turno.length > 0
          ? {
              id: b.bano_turno[0].id_empleado.toString(),
              nombres: b.bano_turno[0].usuario.usuario_detalle?.nombres ?? '',
              apellidos:
                b.bano_turno[0].usuario.usuario_detalle?.apellidos ?? '',
              hora_inicio: b.bano_turno[0].hora_inicio,
            }
          : null,
      bano_turno: undefined,
    }));
    return this.serializar(resultado);
  }

  // ─── 5. OCUPAR BAÑO ──────────────────────────────────────
  async ocuparBano(idBano: bigint, idEmpleado: bigint) {
    const bano = await this.prisma.bano.findUnique({
      where: { id: idBano },
    });
    if (!bano) throw new NotFoundException('Baño no encontrado');
    if (bano.estado === 'mantenimiento') {
      throw new BadRequestException('Este baño está en mantenimiento');
    }
    // ✅ Regla de negocio: sin entrada marcada no hay baño
    //    (hoy en UTC → coincide con la fecha que escribe asistencia)
    const hoy = this.soloFecha(new Date());
    const registro = await this.prisma.horario_registro.findFirst({
      where: { id_empleado: idEmpleado, fecha: hoy },
    });
    if (!registro?.entrada) {
      throw new BadRequestException('Debe marcar entrada antes de ir al baño');
    }
    const turnoActivoBano = await this.prisma.bano_turno.findFirst({
      where: { id_bano: idBano, hora_fin: null },
    });
    if (turnoActivoBano) {
      throw new BadRequestException('Este baño ya está ocupado');
    }
    const turnoActivoEmpleado = await this.prisma.bano_turno.findFirst({
      where: { id_empleado: idEmpleado, hora_fin: null },
    });
    if (turnoActivoEmpleado) {
      throw new BadRequestException(
        'Ya tienes un baño ocupado. Libéralo primero',
      );
    }
    const ahora = new Date(); // ✅ wall-clock del servidor = convención UTC
    const turno = await this.prisma.bano_turno.create({
      data: {
        id_empleado: idEmpleado,
        id_bano: idBano,
        fecha: hoy,
        hora_inicio: ahora,
      },
    });
    await this.prisma.bano.update({
      where: { id: idBano },
      data: { estado: 'ocupado' },
    });
    const banoActualizado = await this.prisma.bano.findUnique({
      where: { id: idBano },
      include: {
        bano_turno: {
          where: { hora_fin: null },
          include: {
            usuario: {
              include: {
                usuario_detalle: {
                  select: { nombres: true, apellidos: true },
                },
              },
            },
          },
          take: 1,
        },
      },
    });
    this.emitir('ocupado', {
      bano: this.serializar(banoActualizado),
      id_empleado: idEmpleado.toString(),
    });
    return this.serializar({ turno, bano: banoActualizado });
  }

  // ─── 6. LIBERAR BAÑO ─────────────────────────────────────
  async liberarBano(idEmpleado: bigint) {
    const turno = await this.prisma.bano_turno.findFirst({
      where: { id_empleado: idEmpleado, hora_fin: null },
      include: { bano: true },
    });
    if (!turno) {
      throw new BadRequestException('No tienes ningún baño ocupado');
    }
    const limite = await this.getLimiteDiario();
    const { turnoCerrado, diarioActual } = await this.cerrarTurno(
      turno,
      new Date(),
      limite,
    );
    const banoLiberado = await this.prisma.bano.findUnique({
      where: { id: turno.id_bano! },
    });
    this.emitir('liberado', {
      bano: this.serializar(banoLiberado),
      diario: this.serializar(diarioActual),
      id_empleado: idEmpleado.toString(),
    });
    return this.serializar({
      turno: turnoCerrado,
      bano: banoLiberado,
      diario: diarioActual,
    });
  }

  // ✅ Núcleo de cierre (lo usan liberar manual y auto-liberación)
  private async cerrarTurno(turno: any, ahora: Date, limite: number) {
    const duracionMin = Math.floor(
      (ahora.getTime() - new Date(turno.hora_inicio).getTime()) / 60000,
    );
    const turnoCerrado = await this.prisma.bano_turno.update({
      where: { id: turno.id },
      data: { hora_fin: ahora, duracion: duracionMin },
    });
    await this.prisma.bano.update({
      where: { id: turno.id_bano! },
      data: { estado: 'disponible' },
    });
    const hoy = this.soloFecha(ahora); // ✅ UTC
    await this.prisma.bano_diario.upsert({
      where: {
        id_empleado_fecha: { id_empleado: turno.id_empleado, fecha: hoy },
      },
      create: {
        id_empleado: turno.id_empleado,
        fecha: hoy,
        tiempo_total: duracionMin,
        exceso: Math.max(0, duracionMin - limite),
      },
      update: { tiempo_total: { increment: duracionMin } },
    });
    // Recalcular exceso acumulado del día (sobre el total, no por turno)
    const diarioActual = await this.prisma.bano_diario.findFirst({
      where: { id_empleado: turno.id_empleado, fecha: hoy },
    });
    if (diarioActual) {
      const excesoAcumulado = Math.max(
        0,
        (diarioActual.tiempo_total ?? 0) - limite,
      );
      await this.prisma.bano_diario.update({
        where: { id: diarioActual.id },
        data: { exceso: excesoAcumulado },
      });
    }
    // ✅ El panel de estadísticas refresca T. BAÑO en vivo
    this.notificarEstadisticas(turno.id_empleado);
    return { turnoCerrado, diarioActual };
  }

  // ─── 7. EXCESO DIARIO ────────────────────────────────────
  async obtenerExcesoDiario(idEmpleado: bigint) {
    const limite = await this.getLimiteDiario();
    const hoy = this.soloFecha(new Date());
    const [diario, turnoActivo] = await Promise.all([
      this.prisma.bano_diario.findFirst({
        where: { id_empleado: idEmpleado, fecha: hoy },
      }),
      this.prisma.bano_turno.findFirst({
        where: { id_empleado: idEmpleado, hora_fin: null },
      }),
    ]);
    const tiempoTotal = diario?.tiempo_total ?? 0;
    const exceso = diario?.exceso ?? 0;
    const ahora = new Date();
    return {
      tiempo_total_min: tiempoTotal,
      tiempo_total_hhmm: this.minutosAHHMM(tiempoTotal),
      exceso_min: exceso,
      exceso_hhmm: this.minutosAHHMM(exceso),
      limite_min: limite,
      restante_min: Math.max(0, limite - tiempoTotal),
      // Segundos del turno abierto, calculados en el servidor (fuente de verdad)
      turno_activo_segundos: turnoActivo
        ? Math.max(
            0,
            Math.floor(
              (ahora.getTime() - new Date(turnoActivo.hora_inicio).getTime()) /
                1000,
            ),
          )
        : null,
    };
  }

  // ─── 8. EXCESO MENSUAL (rango en UTC, coherente con estadísticas) ──
  async obtenerExcesoMensual(
    idEmpleado: bigint,
    mesStr: string,
  ): Promise<number> {
    if (!/^\d{4}-\d{2}$/.test(mesStr)) {
      throw new BadRequestException('Mes inválido, use YYYY-MM');
    }
    const [anio, mes] = mesStr.split('-').map(Number);
    const inicioMes = new Date(Date.UTC(anio, mes - 1, 1));
    const finMes = new Date(Date.UTC(anio, mes, 0, 23, 59, 59));
    const result = await this.prisma.bano_diario.aggregate({
      where: {
        id_empleado: idEmpleado,
        fecha: { gte: inicioMes, lte: finMes },
      },
      _sum: { exceso: true },
    });
    return result._sum.exceso ?? 0;
  }

  // ─── 9. LIBERACIÓN AUTOMÁTICA (Job/Cron) ─────────────────
  async procesarLiberacionAutomatica() {
    const config = await this.getConfig();
    // ✅ Offset desde configuracion (antes quemado en 120)
    const limiteAutoMin = config['bano_liberacion_auto_minutos'] ?? 120;
    const limite = await this.getLimiteDiario();
    const ahora = new Date();
    const turnosActivos = await this.prisma.bano_turno.findMany({
      where: { hora_fin: null },
      include: { bano: true },
    });
    const resultados: any[] = [];
    for (const turno of turnosActivos) {
      const duracionMin = Math.floor(
        (ahora.getTime() - new Date(turno.hora_inicio).getTime()) / 60000,
      );
      if (duracionMin >= limiteAutoMin) {
        await this.cerrarTurno(turno, ahora, limite);
        // ✅ FIX: emitir el baño FRESCO (disponible), no el snapshot ocupado
        const banoActual = await this.prisma.bano.findUnique({
          where: { id: turno.id_bano! },
        });
        this.emitir('liberacion_automatica', {
          bano: this.serializar(banoActual),
          id_empleado: turno.id_empleado.toString(),
        });
        resultados.push({
          turno_id: turno.id.toString(),
          bano_id: turno.id_bano?.toString(),
        });
      }
    }
    return resultados;
  }
}
