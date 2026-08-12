import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { FiltrosEstadisticasDto } from './dto/filtros-estadisticas.dto';
import { ActualizarRegistroDto } from './dto/actualizar-registro.dto';

// Tolerancia de tardanza en minutos segun regla de negocio
const TOLERANCIA_MINUTOS = 10;

@Injectable()
export class EstadisticasService {
  constructor(private readonly prisma: PrismaService) {}

  // Serializa BigInt a string y Date a ISO recursivamente para evitar error 500 de JSON.stringify
  private serializeBigInt(obj: any): any {
    if (obj === null || obj === undefined) return obj;
    if (typeof obj === 'bigint') return obj.toString();
    if (obj instanceof Date) return obj.toISOString();
    if (Array.isArray(obj))
      return obj.map((item) => this.serializeBigInt(item));
    if (typeof obj === 'object') {
      return Object.keys(obj).reduce((acc, key) => {
        acc[key] = this.serializeBigInt(obj[key]);
        return acc;
      }, {} as any);
    }
    return obj;
  }

  // Normaliza rol a lowercase para comparaciones seguras sin importar como venga del JWT
  private normalizeRol(rol: string): string {
    return rol?.toLowerCase().trim() || '';
  }

  // Convierte Date/ISO a clave YYYY-MM-DD usando componentes UTC (elimina desfase de zona con @db.Date)
  private aFechaKey(d: Date | null | undefined): string | null {
    if (!d) return null;
    const x = new Date(d);
    const y = x.getUTCFullYear();
    const m = String(x.getUTCMonth() + 1).padStart(2, '0');
    const day = String(x.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  // Calcula minutos de tardanza en vivo: entrada real vs hora esperada del horario, con tolerancia
  private calcularMinutosTardanza(
    entradaIso: string | null | undefined,
    horaEsperadaIso: string | null | undefined,
  ): number {
    if (!entradaIso || !horaEsperadaIso) return 0;
    const base = entradaIso.slice(0, 10);
    const tiempoEsperado = horaEsperadaIso.includes('T')
      ? horaEsperadaIso.split('T')[1]
      : horaEsperadaIso;
    const [eh, em, es] = tiempoEsperado.split(':');
    const esperada = new Date(`${base}T${eh}:${em}:${parseInt(es) || 0}`);
    const real = new Date(entradaIso.length > 19 ? entradaIso : entradaIso);
    const diffMin = Math.floor((real.getTime() - esperada.getTime()) / 60000);
    return diffMin > TOLERANCIA_MINUTOS ? diffMin : 0;
  }

  // Obtiene la lista de empleados segun el rol, filtrando por estado y excluyendo rol Admin del listado
  async getEmpleadosParaFiltro(
    usuarioIdRaw: string | bigint,
    rolRaw: string,
    estadoRaw?: string,
  ) {
    const usuarioId = BigInt(usuarioIdRaw);
    const rol = this.normalizeRol(rolRaw);
    const estado = (estadoRaw || 'activo').toLowerCase().trim();

    // Solo Admin puede consultar inactivos/todos; resto siempre activos
    const estadoAplicado = rol === 'admin' ? estado : 'activo';
    const whereEstado: any =
      estadoAplicado === 'todos' ? {} : { usuario: { estado: estadoAplicado } };

    // Excluir rol Admin del listado: solo Supervisor, Empleado, Practicante
    const ROLES_PERMITIDOS = ['Supervisor', 'Empleado', 'Practicante'];

    try {
      if (rol === 'admin') {
        const data = await this.prisma.usuario_detalle.findMany({
          where: {
            ...whereEstado,
            rol: { nombre: { in: ROLES_PERMITIDOS } },
          },
          select: {
            id_empleado: true,
            nombres: true,
            apellidos: true,
            rol: { select: { nombre: true } },
            tipo_empleado: { select: { nombre: true } },
            usuario: { select: { estado: true } },
          },
          orderBy: { apellidos: 'asc' },
        });
        return this.serializeBigInt(data);
      } else if (rol === 'supervisor') {
        const equipos = await this.prisma.equipo.findMany({
          where: { supervisor_id: usuarioId },
          select: { id: true },
        });
        const equipoIds = equipos.map((e) => e.id);
        if (equipoIds.length === 0) return [];

        const data = await this.prisma.usuario_detalle.findMany({
          where: {
            ...whereEstado,
            rol: { nombre: { in: ROLES_PERMITIDOS } },
            usuario: {
              ...(whereEstado.usuario || {}),
              equipo_miembro: { some: { id_equipo: { in: equipoIds } } },
            },
          },
          select: {
            id_empleado: true,
            nombres: true,
            apellidos: true,
            rol: { select: { nombre: true } },
            usuario: { select: { estado: true } },
          },
          orderBy: { apellidos: 'asc' },
        });
        return this.serializeBigInt(data);
      }

      throw new ForbiddenException('No tiene permisos para ver esta lista');
    } catch (error) {
      if (error instanceof ForbiddenException) throw error;
      console.error(
        '[EstadisticasService] Error en getEmpleadosParaFiltro:',
        error,
      );
      throw new BadRequestException('Error interno al cargar empleados');
    }
  }

  // Valida si el usuario (admin o supervisor) tiene acceso al empleado solicitado
  private async validarAccesoEmpleado(
    idEmpleado: bigint,
    idUsuario: bigint,
    rol: string,
  ) {
    if (rol === 'admin') return true;
    const equipos = await this.prisma.equipo.findMany({
      where: { supervisor_id: idUsuario },
      select: { id: true },
    });
    const equipoIds = equipos.map((e) => e.id);
    const esMiembro = await this.prisma.equipo_miembro.findFirst({
      where: { id_empleado: idEmpleado, id_equipo: { in: equipoIds } },
    });
    if (!esMiembro)
      throw new ForbiddenException('No tiene permiso sobre este empleado');
    return true;
  }

  // Devuelve el horario vigente del empleado para una fecha, con sus reglas por dia de la semana
  private async obtenerHorarioVigente(idEmpleado: bigint, fechaRef: Date) {
    const asignacion = await this.prisma.empleado_horario.findFirst({
      where: {
        id_empleado: idEmpleado,
        fecha_inicio: { lte: fechaRef },
        OR: [{ fecha_fin: null }, { fecha_fin: { gte: fechaRef } }],
      },
      include: { horario: { include: { horario_dias: true } } },
      orderBy: { fecha_inicio: 'desc' },
    });
    return asignacion?.horario ?? null;
  }

  // Resumen completo por ruta /:anio/:mes/:id - datos precalculados listos para pintar
  async getResumenPorRuta(
    anio: number,
    mes: number,
    idEmpleado: bigint,
    usuarioId: bigint,
    rolRaw: string,
  ) {
    const rol = this.normalizeRol(rolRaw);

    if (mes < 1 || mes > 12)
      throw new BadRequestException('Mes fuera de rango (1-12)');
    if (anio < 2020 || anio > 2050)
      throw new BadRequestException('Año fuera de rango');

    await this.validarAccesoEmpleado(idEmpleado, usuarioId, rol);

    const diasDelMes = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
    const fechaInicio = new Date(Date.UTC(anio, mes - 1, 1, 0, 0, 0));
    const fechaFin = new Date(Date.UTC(anio, mes - 1, diasDelMes, 23, 59, 59));

    // Consultas en paralelo: empleado, registros, banos, TODAS las justificaciones (aprobadas y pendientes) y horario vigente
    const [usuario, registros, banos, justificaciones, horario] =
      await Promise.all([
        this.prisma.usuario_detalle.findUnique({
          where: { id_empleado: idEmpleado },
          select: {
            id_empleado: true,
            nombres: true,
            apellidos: true,
            rol: { select: { nombre: true } },
            tipo_empleado: { select: { nombre: true } },
          },
        }),
        this.prisma.horario_registro.findMany({
          where: {
            id_empleado: idEmpleado,
            fecha: { gte: fechaInicio, lte: fechaFin },
          },
          select: {
            id: true,
            fecha: true,
            estado: true,
            entrada: true,
            salida: true,
            inicio_break: true,
            fin_break: true,
            inicio_almuerzo: true,
            fin_almuerzo: true,
          },
        }),
        this.prisma.bano_diario.findMany({
          where: {
            id_empleado: idEmpleado,
            fecha: { gte: fechaInicio, lte: fechaFin },
          },
          select: { fecha: true, tiempo_total: true, exceso: true },
        }),
        // CAMBIO: Traemos aprobadas Y pendientes (quitamos el filtro estado: 'aprobado')
        this.prisma.justificacion.findMany({
          where: {
            id_empleado: idEmpleado,
            fecha_inicio: { lte: fechaFin },
            fecha_fin: { gte: fechaInicio },
            estado: { in: ['aprobado', 'pendiente'] },
          },
          select: {
            estado: true, // Necesitamos el estado para separarlas
            fecha_inicio: true,
            fecha_fin: true,
            justificacion_dia: { select: { fecha: true } },
          },
        }),
        this.obtenerHorarioVigente(idEmpleado, fechaInicio),
      ]);

    if (!usuario) throw new NotFoundException('Empleado no encontrado');

    // Indexar registros y banos por clave YYYY-MM-DD para acceso O(1) sin ambiguedad de zona horaria
    const registroPorDia = new Map<string, (typeof registros)[number]>();
    for (const r of registros) {
      const k = this.aFechaKey(r.fecha);
      if (k && !registroPorDia.has(k)) registroPorDia.set(k, r);
    }
    const banoPorDia = new Map<string, (typeof banos)[number]>();
    for (const b of banos) {
      const k = this.aFechaKey(b.fecha);
      if (k) banoPorDia.set(k, b);
    }

    // CAMBIO: Separamos en dos Sets: Aprobadas (morado) y Pendientes (azul)
    const justificadoSet = new Set<string>();
    const pendienteSet = new Set<string>();

    for (const j of justificaciones) {
      for (const jd of j.justificacion_dia ?? []) {
        const k = this.aFechaKey(jd.fecha);
        if (k) {
          if (j.estado === 'aprobado') {
            justificadoSet.add(k);
          } else if (j.estado === 'pendiente') {
            pendienteSet.add(k);
          }
        }
      }
    }

    // Reglas de horario por dia de la semana (0=domingo ... 6=sabado)
    const reglaPorDiaSemana = new Map<
      number,
      NonNullable<typeof horario>['horario_dias'][number]
    >();
    if (horario) {
      for (const hd of horario.horario_dias)
        reglaPorDiaSemana.set(hd.dia_semana, hd);
    }

    const kpisMensual = {
      asistencias: 0,
      puntual: 0,
      tardanza: 0,
      falta: 0,
      justificaciones: justificadoSet.size,
      tiempoTardanzaMinutos: 0,
      tiempoBanoMinutos: 0,
    };

    const dias: Record<string, any> = {};
    const prefijoMes = `${anio}-${String(mes).padStart(2, '0')}`;

    for (let dia = 1; dia <= diasDelMes; dia++) {
      const keyDia = `${prefijoMes}-${String(dia).padStart(2, '0')}`;
      const fechaDia = new Date(Date.UTC(anio, mes - 1, dia));
      const diaSemana = fechaDia.getUTCDay();

      const registro = registroPorDia.get(keyDia);
      const bano = banoPorDia.get(keyDia);
      const esJustificado = justificadoSet.has(keyDia);
      const esPendiente = pendienteSet.has(keyDia); // NUEVO
      const regla = reglaPorDiaSemana.get(diaSemana);
      const esLaborable = regla ? !!regla.es_laborable : false;

      // Determinar estado: justificado (aprobado) > pendiente > tardanza/puntual (calculado) > falta (laborable sin registro) > libre
      let estado:
        | 'libre'
        | 'puntual'
        | 'tardanza'
        | 'falta'
        | 'justificado'
        | 'pendiente' = 'libre';
      let minutosTardanza = 0;

      if (registro) {
        kpisMensual.asistencias++;

        // Tardanza calculada en vivo contra la hora esperada del horario vigente
        minutosTardanza = this.calcularMinutosTardanza(
          registro.entrada ? new Date(registro.entrada).toISOString() : null,
          regla?.hora_entrada
            ? new Date(regla.hora_entrada).toISOString()
            : null,
        );

        if (esJustificado) {
          estado = 'justificado';
        } else if (esPendiente) {
          estado = 'pendiente'; // NUEVO: Si hay registro pero está pendiente de aprobación
        } else if (minutosTardanza > 0) {
          estado = 'tardanza';
          kpisMensual.tardanza++;
          kpisMensual.tiempoTardanzaMinutos += minutosTardanza;
        } else {
          estado = 'puntual';
          kpisMensual.puntual++;
        }
      } else if (esLaborable) {
        // Dia laboral sin registro
        if (esJustificado) {
          estado = 'justificado';
        } else if (esPendiente) {
          estado = 'pendiente'; // NUEVO: Si no hay registro pero se solicitó justificación y está pendiente
        } else {
          estado = 'falta';
          kpisMensual.falta++;
        }
      }
      // Si no es laborable y no hay registro => queda 'libre' (gris)

      if (bano) {
        kpisMensual.tiempoBanoMinutos += bano.exceso || 0;
      }

      dias[keyDia] = {
        dia,
        estado,
        registroId: registro?.id ? registro.id.toString() : null,
        entrada: registro?.entrada
          ? new Date(registro.entrada).toISOString()
          : null,
        inicio_break: registro?.inicio_break
          ? new Date(registro.inicio_break).toISOString()
          : null,
        fin_break: registro?.fin_break
          ? new Date(registro.fin_break).toISOString()
          : null,
        inicio_almuerzo: registro?.inicio_almuerzo
          ? new Date(registro.inicio_almuerzo).toISOString()
          : null,
        fin_almuerzo: registro?.fin_almuerzo
          ? new Date(registro.fin_almuerzo).toISOString()
          : null,
        salida: registro?.salida
          ? new Date(registro.salida).toISOString()
          : null,
        tardanza_minutos: minutosTardanza,
        exceso_bano: bano?.exceso || 0,
        justificado: esJustificado,
        esLaborable,
      };
    }

    return this.serializeBigInt({
      usuario,
      dias,
      kpisMensual,
    });
  }

  // Legacy: resumen mensual por query params (se mantiene para compatibilidad)
  async getResumenMensual(
    filtros: FiltrosEstadisticasDto,
    usuarioIdRaw: string | bigint,
    rolRaw: string,
  ) {
    const usuarioId = BigInt(usuarioIdRaw);
    const rol = this.normalizeRol(rolRaw);
    const { mes, anio, empleadoId } = filtros;

    if (empleadoId) {
      await this.validarAccesoEmpleado(BigInt(empleadoId), usuarioId, rol);
    } else if (rol !== 'admin') {
      throw new BadRequestException('Debe seleccionar un empleado');
    }

    const diasDelMes = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
    const fechaInicio = new Date(Date.UTC(anio, mes - 1, 1, 0, 0, 0));
    const fechaFin = new Date(Date.UTC(anio, mes - 1, diasDelMes, 23, 59, 59));

    const whereBase: any = { fecha: { gte: fechaInicio, lte: fechaFin } };
    if (empleadoId) whereBase.id_empleado = BigInt(empleadoId);

    const aHora = (d: Date | null | undefined): string | null =>
      d ? new Date(d).toISOString() : null;

    try {
      const [registros, reportes, justificaciones] = await Promise.all([
        this.prisma.horario_registro.findMany({
          where: whereBase,
          select: {
            id: true,
            fecha: true,
            estado: true,
            entrada: true,
            salida: true,
            inicio_break: true,
            fin_break: true,
            inicio_almuerzo: true,
            fin_almuerzo: true,
          },
        }),
        this.prisma.reporte_diario_empleado.findMany({
          where: whereBase,
          select: {
            fecha: true,
            tardanza_minutos: true,
            exceso_bano: true,
            justificado: true,
          },
        }),
        // CAMBIO: Traemos aprobadas y pendientes
        this.prisma.justificacion.findMany({
          where: {
            id_empleado: empleadoId ? BigInt(empleadoId) : undefined,
            fecha_inicio: { lte: fechaFin },
            fecha_fin: { gte: fechaInicio },
            estado: { in: ['aprobado', 'pendiente'] },
          },
          select: {
            estado: true,
            justificacion_dia: { select: { fecha: true } },
          },
        }),
      ]);

      const registroPorDia = new Map<string, (typeof registros)[number]>();
      for (const r of registros) {
        const k = this.aFechaKey(r.fecha);
        if (k && !registroPorDia.has(k)) registroPorDia.set(k, r);
      }
      const reportePorDia = new Map<string, (typeof reportes)[number]>();
      for (const r of reportes) {
        const k = this.aFechaKey(r.fecha);
        if (k) reportePorDia.set(k, r);
      }

      // CAMBIO: Dos sets para el legado
      const justificadoSet = new Set<string>();
      const pendienteSet = new Set<string>();
      for (const j of justificaciones) {
        for (const jd of j.justificacion_dia ?? []) {
          const k = this.aFechaKey(jd.fecha);
          if (k) {
            if (j.estado === 'aprobado') justificadoSet.add(k);
            else if (j.estado === 'pendiente') pendienteSet.add(k);
          }
        }
      }

      const kpis = {
        asistencias: 0,
        puntual: 0,
        tardanza: 0,
        falta: 0,
        justificaciones: justificaciones.filter((j) => j.estado === 'aprobado')
          .length,
        tiempoTardanzaMinutos: 0,
        tiempoBanoMinutos: 0,
      };
      const diasCalendario = [];
      const prefijoMes = `${anio}-${String(mes).padStart(2, '0')}`;

      for (let dia = 1; dia <= diasDelMes; dia++) {
        const keyDia = `${prefijoMes}-${String(dia).padStart(2, '0')}`;
        const registroDia = registroPorDia.get(keyDia);
        const reporteDia = reportePorDia.get(keyDia);

        const esJustificado =
          justificadoSet.has(keyDia) || !!reporteDia?.justificado;
        const esPendiente = pendienteSet.has(keyDia); // NUEVO

        let estadoVisual:
          | 'libre'
          | 'puntual'
          | 'tardanza'
          | 'falta'
          | 'justificado'
          | 'pendiente' = 'libre';

        if (registroDia) {
          kpis.asistencias++;
          if (esJustificado) estadoVisual = 'justificado';
          else if (esPendiente)
            estadoVisual = 'pendiente'; // NUEVO
          else if (registroDia.estado === 'falta') {
            kpis.falta++;
            estadoVisual = 'falta';
          } else if (registroDia.estado === 'tardanza') {
            kpis.tardanza++;
            estadoVisual = 'tardanza';
          } else {
            kpis.puntual++;
            estadoVisual = 'puntual';
          }
          if (reporteDia) {
            kpis.tiempoTardanzaMinutos += reporteDia.tardanza_minutos || 0;
            kpis.tiempoBanoMinutos += reporteDia.exceso_bano || 0;
          }
        } else if (reporteDia || esPendiente || esJustificado) {
          // Modificado para capturar pendientes sin reporte
          if (esPendiente) {
            estadoVisual = 'pendiente';
          } else if (esJustificado) {
            estadoVisual = 'justificado';
          } else {
            kpis.asistencias++;
            kpis.tiempoTardanzaMinutos += reporteDia?.tardanza_minutos || 0;
            kpis.tiempoBanoMinutos += reporteDia?.exceso_bano || 0;
            estadoVisual = 'falta';
          }
        }

        diasCalendario.push({
          dia,
          estado: estadoVisual,
          registroId: registroDia?.id ? registroDia.id.toString() : null,
          entrada: aHora(registroDia?.entrada),
          inicioBreak: aHora(registroDia?.inicio_break),
          finBreak: aHora(registroDia?.fin_break),
          inicioAlmuerzo: aHora(registroDia?.inicio_almuerzo),
          finAlmuerzo: aHora(registroDia?.fin_almuerzo),
          salida: aHora(registroDia?.salida),
          minutosTardanza: reporteDia?.tardanza_minutos || 0,
        });
      }

      return { kpis, diasCalendario };
    } catch (error) {
      console.error('[EstadisticasService] Error en getResumenMensual:', error);
      throw new BadRequestException('Error interno al calcular estadísticas');
    }
  }

  // Edita un registro de horario y recalcula la tardanza aplicando tolerancia
  async actualizarRegistro(
    registroId: string,
    dto: ActualizarRegistroDto,
    usuarioIdRaw: string | bigint,
    rolRaw: string,
  ) {
    const usuarioId = BigInt(usuarioIdRaw);
    const rol = this.normalizeRol(rolRaw);
    const idBigInt = BigInt(registroId);

    try {
      const registro = await this.prisma.horario_registro.findUnique({
        where: { id: idBigInt },
        include: {
          usuario: {
            include: {
              empleado_horario: {
                include: { horario: { include: { horario_dias: true } } },
              },
            },
          },
        },
      });

      if (!registro) throw new NotFoundException('Registro no encontrado');

      if (rol === 'supervisor') {
        const keysPermitidas = ['entrada', 'observacion'];
        const keysEnviadas = Object.keys(dto).filter(
          (k) => dto[k] !== undefined,
        );
        const tieneProhibidos = keysEnviadas.some(
          (k) => !keysPermitidas.includes(k),
        );
        if (tieneProhibidos)
          throw new ForbiddenException(
            'Supervisores solo pueden editar la hora de entrada',
          );
        await this.validarAccesoEmpleado(registro.id_empleado, usuarioId, rol);
      }

      const datosActualizar: any = { ...dto };
      let nuevoEstado = registro.estado;
      let nuevosMinutosTardanza = 0;

      if (dto.entrada) {
        const nuevaEntrada = new Date(dto.entrada);
        const diaSemana = nuevaEntrada.getDay();
        const asignacionHorario = registro.usuario.empleado_horario.find(
          (eh) => {
            const inicio = new Date(eh.fecha_inicio);
            const fin = eh.fecha_fin ? new Date(eh.fecha_fin) : null;
            return inicio <= nuevaEntrada && (!fin || fin >= nuevaEntrada);
          },
        );

        if (asignacionHorario) {
          const reglaDia = asignacionHorario.horario.horario_dias.find(
            (hd) => hd.dia_semana === diaSemana,
          );
          if (reglaDia && reglaDia.es_laborable && reglaDia.hora_entrada) {
            const horaEsperada = new Date(nuevaEntrada);
            const [horas, minutos, segundos] = reglaDia.hora_entrada
              .toISOString()
              .split('T')[1]
              .split(':');
            horaEsperada.setHours(
              parseInt(horas),
              parseInt(minutos),
              parseInt(segundos.split('.')[0]),
              0,
            );
            const diffMins = Math.floor(
              (nuevaEntrada.getTime() - horaEsperada.getTime()) / 60000,
            );
            if (diffMins > TOLERANCIA_MINUTOS) {
              nuevoEstado = 'tardanza';
              nuevosMinutosTardanza = diffMins;
            } else {
              nuevoEstado = 'puntual';
              nuevosMinutosTardanza = 0;
            }
          }
        }
        datosActualizar.estado = nuevoEstado;
      }

      const resultado = await this.prisma.$transaction(async (tx) => {
        const registroActualizado = await tx.horario_registro.update({
          where: { id: idBigInt },
          data: datosActualizar,
        });
        if (dto.entrada && registro.fecha) {
          await tx.reporte_diario_empleado.upsert({
            where: {
              id_empleado_fecha: {
                id_empleado: registro.id_empleado,
                fecha: registro.fecha,
              },
            },
            update: {
              tardanza_minutos: nuevosMinutosTardanza,
              justificado: nuevoEstado === 'puntual' ? false : undefined,
            },
            create: {
              id_empleado: registro.id_empleado,
              fecha: registro.fecha,
              tardanza_minutos: nuevosMinutosTardanza,
            },
          });
        }
        return registroActualizado;
      });

      return this.serializeBigInt(resultado);
    } catch (error) {
      if (
        error instanceof ForbiddenException ||
        error instanceof NotFoundException
      )
        throw error;
      console.error(
        '[EstadisticasService] Error en actualizarRegistro:',
        error,
      );
      throw new BadRequestException('Error interno al actualizar registro');
    }
  }
}
