import {
  Inject,
  Injectable,
  NotFoundException,
  BadRequestException,
  forwardRef,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { BanoGateway } from './bano.gateway';
import { EstadisticasGateway } from '../estadisticas/estadisticas.gateway';
import { CrearBanoDto } from './dto/crear-bano.dto';
import { EditarBanoDto } from './dto/editar-bano.dto';

@Injectable()
export class BanosService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(forwardRef(() => BanoGateway))
    private readonly gateway: BanoGateway,
    private readonly estadisticasGateway: EstadisticasGateway,
  ) {}

  private configCache: { data: Record<string, number>; exp: number } | null =
    null;

  async getConfig(): Promise<Record<string, number>> {
    const now = Date.now();
    if (this.configCache && this.configCache.exp > now) {
      return this.configCache.data;
    }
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

  private async getLimiteDiario(): Promise<number> {
    const config = await this.getConfig();
    return config['bano_maximo_minutos'] ?? 20;
  }

  /** Tiempo ilimitado para administradores: sin auto-liberación ni exceso. */
  private async esAdmin(idEmpleado: bigint): Promise<boolean> {
    const detalle = await this.prisma.usuario_detalle.findUnique({
      where: { id_empleado: idEmpleado },
      include: { rol: true },
    });
    return (detalle?.rol?.nombre ?? '').toLowerCase() === 'admin';
  }

  private emitir(tipo: string, payload: any) {
    try {
      this.gateway?.notificarCambio(tipo, payload);
    } catch (e) {
      console.error('[Banos] fallo emit socket:', e);
    }
  }

  private notificarEstadisticas(idEmpleado: bigint) {
    try {
      this.estadisticasGateway?.notificarRegistroActualizado({
        id_empleado: idEmpleado.toString(),
        tipo: 'bano',
      });
    } catch (e) {
      console.error('[Banos] fallo puente estadisticas:', e);
    }
  }

  private soloFecha(date: Date): Date {
    return new Date(
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
    );
  }

  private ahoraPeru(): Date {
    const ahora = new Date();
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Lima',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    const parts = formatter.formatToParts(ahora);
    const get = (type: string) =>
      parts.find((part) => part.type === type)?.value || '0';
    return new Date(
      Date.UTC(
        parseInt(get('year'), 10),
        parseInt(get('month'), 10) - 1,
        parseInt(get('day'), 10),
        parseInt(get('hour'), 10),
        parseInt(get('minute'), 10),
        parseInt(get('second'), 10),
      ),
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

  private segundosAHHMMSS(segundos: number): string {
    const total = Math.max(0, Math.floor(segundos));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;

    if (h > 0) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }

    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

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
    const urlImagenUpdate = archivo
      ? `/uploads/banos/${archivo.filename}`
      : dto.eliminar_imagen === 'true' || dto.eliminar_imagen === '1'
      ? null
      : undefined;

    const actualizado = await this.prisma.bano.update({
      where: { id },
      data: {
        ...(dto.nombre && { nombre: dto.nombre }),
        ...(dto.piso && { piso: dto.piso }),
        ...(dto.estado && { estado: dto.estado }),
        ...(urlImagenUpdate !== undefined && { url_imagen: urlImagenUpdate }),
      },
    });
    this.emitir('estado_cambiado', { bano: this.serializar(actualizado) });
    return this.serializar(actualizado);
  }

  async eliminarBano(id: bigint) {
    const bano = await this.prisma.bano.findUnique({ where: { id } });
    if (!bano) throw new NotFoundException('Baño no encontrado');

    const turnoActivo = await this.prisma.bano_turno.findFirst({
      where: { id_bano: id, hora_fin: null },
    });
    if (turnoActivo) {
      throw new BadRequestException(
        'No se puede desactivar un baño que está ocupado',
      );
    }

    const actualizado = await this.prisma.bano.update({
      where: { id },
      data: { estado: 'inactivo' },
    });

    this.emitir('bano_eliminado', {
      id: id.toString(),
      bano: this.serializar(actualizado),
    });
    return { eliminado: true, id: id.toString() };
  }

  async reactivarBano(id: bigint) {
    const bano = await this.prisma.bano.findUnique({ where: { id } });
    if (!bano) throw new NotFoundException('Baño no encontrado');

    if (bano.estado !== 'inactivo') {
      throw new BadRequestException('Solo se pueden reactivar baños inactivos');
    }

    const actualizado = await this.prisma.bano.update({
      where: { id },
      data: { estado: 'disponible' },
    });

    this.emitir('estado_cambiado', { bano: this.serializar(actualizado) });
    return this.serializar(actualizado);
  }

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

  async ocuparBano(idBano: bigint, idEmpleado: bigint, rolJwt?: string) {
    const bano = await this.prisma.bano.findUnique({ where: { id: idBano } });
    if (!bano) throw new NotFoundException('Baño no encontrado');
    if (bano.estado === 'mantenimiento') {
      throw new BadRequestException('Este baño está en mantenimiento');
    }
    const hoy = this.soloFecha(this.ahoraPeru());
    // ✅ Admin puede ir al baño sin marcar entrada (verifica por JWT primero, luego BD)
    const esAdminPorJwt = rolJwt === 'admin';
    const esAdminBd = esAdminPorJwt ? true : await this.esAdmin(idEmpleado);
    if (!esAdminBd) {
      const registro = await this.prisma.horario_registro.findFirst({
        where: { id_empleado: idEmpleado, fecha: hoy },
      });
      if (!registro?.entrada) {
        throw new BadRequestException(
          'Debe marcar entrada antes de ir al baño',
        );
      }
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
    const ahora = new Date();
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
    const ocupante = banoActualizado?.bano_turno?.[0];
    this.emitir('ocupado', {
      bano: {
        ...this.serializar(banoActualizado),
        ocupado_por: ocupante
          ? {
            id: ocupante.id_empleado.toString(),
            nombres: ocupante.usuario?.usuario_detalle?.nombres ?? '',
            apellidos: ocupante.usuario?.usuario_detalle?.apellidos ?? '',
            hora_inicio: ocupante.hora_inicio,
          }
          : null,
        bano_turno: undefined,
      },
      id_empleado: idEmpleado.toString(),
    });
    return this.serializar({ turno, bano: banoActualizado });
  }

  async liberarBano(idEmpleado: bigint) {
    const turno = await this.prisma.bano_turno.findFirst({
      where: { id_empleado: idEmpleado, hora_fin: null },
      include: { bano: true },
    });
    if (!turno) {
      throw new BadRequestException('No tienes ningún baño ocupado');
    }
    const limite = await this.getLimiteDiario();
    const esAdmin = await this.esAdmin(idEmpleado);
    const { turnoCerrado, diarioActual } = await this.cerrarTurno(
      turno,
      new Date(),
      limite,
      esAdmin,
    );
    const banoLiberado = await this.prisma.bano.findUnique({
      where: { id: turno.id_bano! },
    });
    this.emitir('liberado', {
      bano: { ...this.serializar(banoLiberado), ocupado_por: null },
      diario: this.serializar(diarioActual),
      id_empleado: idEmpleado.toString(),
    });
    return this.serializar({
      turno: turnoCerrado,
      bano: banoLiberado,
      diario: diarioActual,
    });
  }

  private async cerrarTurno(
    turno: any,
    ahora: Date,
    limite: number,
    esAdmin = false,
  ) {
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
    const hoy = this.soloFecha(ahora);
    // ✅ Administradores: tiempo ilimitado, nunca acumulan exceso
    await this.prisma.bano_diario.upsert({
      where: {
        id_empleado_fecha: { id_empleado: turno.id_empleado, fecha: hoy },
      },
      create: {
        id_empleado: turno.id_empleado,
        fecha: hoy,
        tiempo_total: duracionMin,
        exceso: esAdmin ? 0 : Math.max(0, duracionMin - limite),
      },
      update: { tiempo_total: { increment: duracionMin } },
    });
    const diarioActual = await this.prisma.bano_diario.findFirst({
      where: { id_empleado: turno.id_empleado, fecha: hoy },
    });
    if (diarioActual) {
      const excesoAcumulado = esAdmin
        ? 0
        : Math.max(0, (diarioActual.tiempo_total ?? 0) - limite);
      await this.prisma.bano_diario.update({
        where: { id: diarioActual.id },
        data: { exceso: excesoAcumulado },
      });
    }
    this.notificarEstadisticas(turno.id_empleado);
    return { turnoCerrado, diarioActual };
  }

  async obtenerExcesoDiario(idEmpleado: bigint) {
    const limite = await this.getLimiteDiario();

    const hoy = this.soloFecha(this.ahoraPeru());
    const manana = new Date(hoy);
    manana.setUTCDate(manana.getUTCDate() + 1);

    const ahora = new Date();

    const [diario, turnosHoy, turnoActivo] = await Promise.all([
      this.prisma.bano_diario.findFirst({
        where: { id_empleado: idEmpleado, fecha: hoy },
      }),
      this.prisma.bano_turno.findMany({
        where: {
          id_empleado: idEmpleado,
          hora_inicio: { gte: hoy, lt: manana },
        },
        select: { hora_inicio: true, hora_fin: true },
        orderBy: { hora_inicio: 'asc' },
      }),
      this.prisma.bano_turno.findFirst({
        where: { id_empleado: idEmpleado, hora_fin: null },
        select: { hora_inicio: true },
      }),
    ]);

    let usadoTotalSegundos = 0;
    for (const t of turnosHoy) {
      const inicio = new Date(t.hora_inicio).getTime();
      const fin = t.hora_fin ? new Date(t.hora_fin).getTime() : ahora.getTime();
      usadoTotalSegundos += Math.max(0, Math.floor((fin - inicio) / 1000));
    }

    const turnoActivoSegundos = turnoActivo
      ? Math.max(
          0,
          Math.floor(
            (ahora.getTime() - new Date(turnoActivo.hora_inicio).getTime()) /
              1000,
          ),
        )
      : null;

    const limiteSegundos = limite * 60;
    const restanteSegundos = Math.max(0, limiteSegundos - usadoTotalSegundos);
    const excesoSegundos = Math.max(0, usadoTotalSegundos - limiteSegundos);

    return {
      tiempo_total_min: Math.floor(usadoTotalSegundos / 60),
      tiempo_total_hhmm: this.segundosAHHMMSS(usadoTotalSegundos),
      exceso_min: Math.floor(excesoSegundos / 60),
      exceso_hhmm: this.segundosAHHMMSS(excesoSegundos),
      limite_min: limite,
      restante_min: Math.floor(restanteSegundos / 60),
      usado_total_segundos: usadoTotalSegundos,
      restante_segundos: restanteSegundos,
      exceso_segundos: excesoSegundos,
      turno_activo_segundos: turnoActivoSegundos,
      diario_tiempo_total_min: diario?.tiempo_total ?? 0,
      diario_exceso_min: diario?.exceso ?? 0,
    };
  }

  /** Historial de uso de baños del día de HOY (solo hoy), para admin/supervisor. */
  async obtenerHistorialHoy() {
    const hoy = this.soloFecha(this.ahoraPeru());
    const ahora = new Date();
    const turnos = await this.prisma.bano_turno.findMany({
      where: { fecha: hoy },
      include: {
        bano: true,
        usuario: {
          include: {
            usuario_detalle: { include: { rol: true } },
          },
        },
      },
      orderBy: { hora_inicio: 'desc' },
    });

    const resultado = turnos.map((t) => {
      const detalle = t.usuario?.usuario_detalle;
      const enCurso = !t.hora_fin;
      const inicioMs = new Date(t.hora_inicio).getTime();
      const finMs = t.hora_fin ? new Date(t.hora_fin).getTime() : ahora.getTime();
      const duracionSegundos = Math.max(0, Math.floor((finMs - inicioMs) / 1000));

      return {
        id: t.id,
        id_empleado: t.id_empleado,
        nombre_completo: detalle
          ? `${detalle.nombres} ${detalle.apellidos}`.trim()
          : 'Empleado',
        foto_perfil: detalle?.url_foto_perfil ?? null,
        rol: detalle?.rol?.nombre ?? '—',
        bano_nombre: t.bano?.nombre ?? '—',
        hora_inicio: t.hora_inicio,
        hora_fin: t.hora_fin,
        duracion_segundos: duracionSegundos,
        en_curso: enCurso,
      };
    });

    return this.serializar(resultado);
  }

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

  @Cron(CronExpression.EVERY_10_MINUTES)
  async procesarLiberacionAutomatica() {
    const config = await this.getConfig();
    const limiteAutoMin = config['bano_liberacion_auto_minutos'] ?? 120;
    const limite = await this.getLimiteDiario();
    const ahora = new Date();
    const turnosActivos = await this.prisma.bano_turno.findMany({
      where: { hora_fin: null },
      include: {
        bano: true,
        usuario: { include: { usuario_detalle: { include: { rol: true } } } },
      },
    });
    const resultados: any[] = [];
    for (const turno of turnosActivos) {
      // ✅ Administradores: tiempo ilimitado, nunca se liberan automáticamente
      const esAdmin =
        (turno.usuario?.usuario_detalle?.rol?.nombre ?? '').toLowerCase() ===
        'admin';
      if (esAdmin) continue;
      const duracionMin = Math.floor(
        (ahora.getTime() - new Date(turno.hora_inicio).getTime()) / 60000,
      );
      if (duracionMin >= limiteAutoMin) {
        await this.cerrarTurno(turno, ahora, limite);
        const banoActual = await this.prisma.bano.findUnique({
          where: { id: turno.id_bano! },
        });
        this.emitir('liberacion_automatica', {
        bano: { ...this.serializar(banoActual), ocupado_por: null },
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
