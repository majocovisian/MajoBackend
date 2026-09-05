import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { EquiposService } from '../equipos/equipos.service';

@Injectable()
export class EmpleadosService {
  constructor(
    private prisma: PrismaService,
    private equiposService: EquiposService,
  ) { }

  private includeEmpleado() {
    return {
      usuario_detalle: {
        include: {
          rol: true,
          tipo_empleado: true,
          horario: true,
          nacionalidad: true,
          distrito: true,
        },
      },
      usuario_contacto: true,
      usuario_identidad: { include: { doc_identidad: true } },
      usuario_banco: { include: { banco: true } },
      usuario_hijo: {
        include: { hijo_documento: { include: { doc_identidad: true } } },
      },
      usuario_practicante: true,
    };
  }

  mapEmpleado(u: any) {
    const det = u.usuario_detalle;
    return {
      id: Number(u.id),
      name: det ? `${det.nombres} ${det.apellidos}`.trim() : u.usuario,
      apellidos: det?.apellidos ?? '',
      type:
        det?.rol?.nombre === 'Admin'
          ? 'Administrador'
          : (det?.rol?.nombre ?? 'Empleado'),
      role: det?.tipo_empleado?.nombre ?? '—',
      status:
        u.estado === 'activo'
          ? 'Activo'
          : u.estado === 'inactivo'
            ? 'Inactivo'
            : u.estado,
      horario: det?.horario?.nombre ?? '—',
      photo: det?.url_foto_perfil ?? '',
      fechaNacimiento: det?.fecha_nacimiento
        ? new Date(det.fecha_nacimiento).toISOString().slice(0, 10)
        : '',
      fechaIngreso: det?.fecha_ingreso
        ? new Date(det.fecha_ingreso).toISOString().slice(0, 10)
        : '',
      origenRegistro: u.origen === 'codigo' ? 'auto_registro' : 'admin',
      usuarioRed: u.usuario,
      email: u.correo_empresarial || u.usuario_contacto?.correo_personal || '',
      telefono: u.usuario_contacto?.telefono || '',
      direccion: det?.direccion ?? '',
      nacionalidad: det?.nacionalidad?.nombre ?? '',
      distrito: det?.distrito?.nombre ?? '',
      dni: u.usuario_identidad?.numero_documento ?? '',
      tipoDocumento: u.usuario_identidad?.doc_identidad?.nombre ?? '',
      banco: u.usuario_banco?.banco?.nombre ?? '',
      cci: u.usuario_banco?.cci ?? '',
      creadoPor: (u as any).creado_por ?? null,
      // ✅ Práctica: textos guardados + fallback de instituto por nombre
      practica: u.usuario_practicante
        ? {
          institucion: u.usuario_practicante.institucion ?? null,
          carrera: u.usuario_practicante.carrera ?? null,
          instituto:
            (u.usuario_practicante as any).instituto?.nombre ??
            u.usuario_practicante.institucion ??
            null,
          ciclo: (u.usuario_practicante as any).ciclo?.nombre ?? null,
          inicio: u.usuario_practicante.fecha_inicio
            ? new Date(u.usuario_practicante.fecha_inicio).toISOString().slice(0, 10)
            : null,
          fin: u.usuario_practicante.fecha_fin
            ? new Date(u.usuario_practicante.fecha_fin).toISOString().slice(0, 10)
            : null,
        }
        : null,
      hijos: (u.usuario_hijo ?? []).map((h: any) => ({
        id: Number(h.id),
        nombres: h.nombres,
        apellidos: h.apellidos,
        fechaNacimiento: h.fecha_nacimiento
          ? new Date(h.fecha_nacimiento).toISOString().slice(0, 10)
          : null,
        urlDocumento: (h as any).url_documento ?? null,
        tipoDocumento: h.hijo_documento?.[0]?.doc_identidad?.nombre ?? null,
        numeroDocumento: h.hijo_documento?.[0]?.numero_documento ?? null,
      })),
    };
  }

  async findAll() {
    const rows = await this.prisma.usuario.findMany({
      where: { estado: { in: ['activo', 'inactivo'] } },
      include: this.includeEmpleado(),
      orderBy: { id: 'asc' },
    });
    return rows.map((r) => this.mapEmpleado(r));
  }

  async catalogos() {
    const [
      cargos,
      institutos,
      carreras,
      ciclos,
      horarios,
      nacionalidades,
      distritos,
      bancos,
      docs,
    ] = await Promise.all([
      this.prisma.tipo_empleado.findMany({ orderBy: { nombre: 'asc' } }),
      this.prisma.instituto.findMany({ orderBy: { nombre: 'asc' } }),
      this.prisma.carrera.findMany({ orderBy: { nombre: 'asc' } }),
      this.prisma.ciclo.findMany({ orderBy: { id: 'asc' } }),
      this.prisma.horario.findMany({ orderBy: { id: 'asc' } }),
      this.prisma.nacionalidad.findMany({ orderBy: { id: 'asc' } }),
      this.prisma.distrito.findMany({ orderBy: { nombre: 'asc' } }),
      this.prisma.banco.findMany({ orderBy: { id: 'asc' } }),
      this.prisma.doc_identidad.findMany({ orderBy: { id: 'asc' } }),
    ]);

    const toId = (x: any) => ({ id: String(x.id), nombre: x.nombre });

    return {
      cargos: cargos.map((c: any) => ({
        id: String(c.id),
        nombre: c.nombre,
        modalidad: c.modalidad,
      })),
      institutos: institutos.map((i: any) => ({ ...toId(i), tipo: i.tipo })),
      carreras: carreras.map((c: any) => ({
        ...toId(c),
        id_instituto: String(c.id_instituto),
      })),
      ciclos: ciclos.map(toId),
      horarios: horarios.map(toId),
      nacionalidad: nacionalidades.map(toId),
      distrito: distritos.map(toId),
      bancos: bancos.map(toId),
      docs: docs.map(toId),
    };
  }

  private async resolverIds(dto: any) {
    const [
      cargo,
      horario,
      nacionalidad,
      distrito,
      banco,
      instituto,
      carrera,
      ciclo,
      doc,
    ] = await Promise.all([
      dto.cargo
        ? this.prisma.tipo_empleado.findFirst({ where: { nombre: dto.cargo } })
        : null,
      dto.horario
        ? this.prisma.horario.findFirst({ where: { nombre: dto.horario } })
        : null,
      dto.nacionalidad
        ? this.prisma.nacionalidad.findFirst({
          where: { nombre: dto.nacionalidad },
        })
        : null,
      dto.distrito
        ? this.prisma.distrito.findFirst({ where: { nombre: dto.distrito } })
        : null,
      dto.banco
        ? this.prisma.banco.findFirst({ where: { nombre: dto.banco } })
        : null,
      dto.institucion
        ? this.prisma.instituto.findFirst({
          where: { nombre: dto.institucion },
        })
        : null,
      dto.carrera
        ? this.prisma.carrera.findFirst({ where: { nombre: dto.carrera } })
        : null,
      dto.ciclo
        ? this.prisma.ciclo.findFirst({ where: { nombre: dto.ciclo } })
        : null,
      this.prisma.doc_identidad.findFirst({
        where: { nombre: dto.tipoDocumento || 'DNI' },
      }),
    ]);

    return {
      cargo,
      horario,
      nacionalidad,
      distrito,
      banco,
      instituto,
      carrera,
      ciclo,
      doc,
    };
  }

  private calcularRolId(dto: any): number {
    return ['Supervisor'].includes(dto.rol || dto.type)
      ? 2
      : ['Practicante'].includes(dto.rol || dto.type)
        ? 4
        : ['Admin', 'Administrador'].includes(dto.rol || dto.type)
          ? 1
          : 3;
  }

  async crearUsuarioCompleto(
    tx: any,
    dto: any,
    estado: string,
    origen: string,
    creadoPor: string | null = null,
  ) {
    const r = await this.resolverIds(dto);
    const rolId = this.calcularRolId(dto);

    const u = await tx.usuario.create({
      data: {
        usuario: dto.usuarioRed,
        correo_empresarial: dto.email || null,
        password: dto.password,
        estado,
        origen,
        codigo_usado: dto.codigo || null,
        creado_por: creadoPor,
      },
    });

    await tx.usuario_detalle.create({
      data: {
        id_empleado: u.id,
        nombres: dto.nombres,
        apellidos: dto.apellidos,
        fecha_nacimiento: dto.fechaNacimiento
          ? new Date(dto.fechaNacimiento)
          : null,
        id_rol: rolId,
        id_tipo_empleado: r.cargo?.id ?? null,
        id_horario: r.horario?.id ?? null,
        id_nacionalidad: r.nacionalidad?.id ?? null,
        id_distrito: r.distrito?.id ?? null,
        direccion: dto.direccion || null,
        url_foto_perfil: dto.photo || null,
      },
    });

    if (dto.numeroDocumento) {
      await tx.usuario_identidad.create({
        data: {
          id_empleado: u.id,
          id_doc_identidad: r.doc?.id ?? 1,
          numero_documento: dto.numeroDocumento,
        },
      });
    }

    await tx.usuario_contacto.create({
      data: {
        id_empleado: u.id,
        correo_personal: dto.email || null,
        telefono: dto.telefono || null,
        whatsapp: dto.telefono || null,
      },
    });

    if (r.banco && (dto.cci || dto.numeroCuenta)) {
      await tx.usuario_banco.create({
        data: {
          id_empleado: u.id,
          id_banco: r.banco.id,
          cci: dto.cci || null,
          numero_cuenta: dto.numeroCuenta || null,
        },
      });
    }

    // ✅ PRÁCTICAS al crear
    if (rolId === 4) {
      const ini = dto.practicaInicio
        ? new Date(dto.practicaInicio)
        : new Date();
      const fin = dto.practicaFin
        ? new Date(dto.practicaFin)
        : new Date(new Date(ini).setMonth(ini.getMonth() + 6));

      await tx.usuario_practicante.create({
        data: {
          id_empleado: u.id,
          institucion: dto.institucion || '—',
          carrera: dto.carrera || '—',
          fecha_inicio: ini,
          fecha_fin: fin,
          id_instituto: r.instituto?.id ?? null,
          id_carrera: r.carrera?.id ?? null,
          id_ciclo: r.ciclo?.id ?? null,
        },
      });
    }

    // ✅ HIJOS: fecha de nacimiento REAL + foto/PDF
    for (const h of dto.hijos || []) {
      const anio = new Date().getFullYear() - (Number(h.edad) || 0);
      const hijoCreado = await tx.usuario_hijo.create({
        data: {
          id_empleado: u.id,
          nombres: h.nombre || '',
          apellidos: h.apellidos || '',
          fecha_nacimiento:
            h.fechaNacimiento || h.fecha_nacimiento
              ? new Date(h.fechaNacimiento || h.fecha_nacimiento)
              : new Date(`${anio}-01-01`),
          url_documento: h.urlDocumento || h.url_documento || null,
        },
      });

      if (h.dni && h.tipoDocumento) {
        const docHijo = await tx.doc_identidad.findFirst({
          where: { nombre: h.tipoDocumento },
        });

        await tx.hijo_documento.create({
          data: {
            id_hijo: hijoCreado.id,
            id_doc_identidad: docHijo?.id ?? 1,
            numero_documento: h.dni,
          },
        });
      }
    }

    return u;
  }

  async crearDirecto(dto: any, creadoPor: string | null = null) {
    if (!dto.usuarioRed || !dto.nombres || !dto.apellidos)
      throw new BadRequestException(
        'usuarioRed, nombres y apellidos son obligatorios',
      );

    if (
      await this.prisma.usuario.findUnique({
        where: { usuario: dto.usuarioRed },
      })
    )
      throw new BadRequestException('El usuario de red ya existe');

    const u = await this.prisma.$transaction((tx) =>
      this.crearUsuarioCompleto(tx, dto, 'activo', 'admin', creadoPor),
    );

    return this.mapEmpleado(
      await this.prisma.usuario.findUnique({
        where: { id: u.id },
        include: this.includeEmpleado(),
      }),
    );
  }

  async actualizar(id: string, dto: any) {
    const bid = BigInt(id);
    const existe = await this.prisma.usuario.findUnique({ where: { id: bid } });
    if (!existe) throw new NotFoundException('Empleado no encontrado');

    const r = await this.resolverIds(dto);
    const rolId = this.calcularRolId(dto);

    await this.prisma.$transaction(async (tx) => {
      await tx.usuario.update({
        where: { id: bid },
        data: {
          usuario: dto.usuarioRed ?? existe.usuario,
          correo_empresarial: dto.email || null,
          ...(dto.password ? { password: dto.password } : {}),
        },
      });

      await tx.usuario_detalle.update({
        where: { id_empleado: bid },
        data: {
          nombres: dto.nombres,
          apellidos: dto.apellidos,
          id_rol: rolId,
          fecha_nacimiento: dto.fechaNacimiento
            ? new Date(dto.fechaNacimiento)
            : null,
          id_tipo_empleado: r.cargo?.id ?? null,
          id_horario: r.horario?.id ?? null,
          id_nacionalidad: r.nacionalidad?.id ?? null,
          id_distrito: r.distrito?.id ?? null,
          direccion: dto.direccion || null,
          url_foto_perfil: dto.photo || null,
        },
      });

      if (r.horario) {
        const nowUtc = new Date();
        const hoy = new Date(
          Date.UTC(nowUtc.getUTCFullYear(), nowUtc.getUTCMonth(), nowUtc.getUTCDate()),
        );
        const vigente = await tx.empleado_horario.findFirst({
          where: { id_empleado: bid, fecha_fin: null },
        });
        if (!vigente) {
          await tx.empleado_horario.create({
            data: { id_empleado: bid, id_horario: r.horario.id, fecha_inicio: hoy },
          });
        } else if (vigente.id_horario !== r.horario.id) {
          await tx.empleado_horario.update({
            where: { id: vigente.id },
            data: { fecha_fin: hoy },
          });
          await tx.empleado_horario.create({
            data: { id_empleado: bid, id_horario: r.horario.id, fecha_inicio: hoy },
          });
        }
      }

      if (dto.numeroDocumento) {
        await tx.usuario_identidad.upsert({
          where: { id_empleado: bid },
          update: {
            id_doc_identidad: r.doc?.id ?? 1,
            numero_documento: dto.numeroDocumento,
          },
          create: {
            id_empleado: bid,
            id_doc_identidad: r.doc?.id ?? 1,
            numero_documento: dto.numeroDocumento,
          },
        });
      }

      await tx.usuario_contacto.upsert({
        where: { id_empleado: bid },
        update: {
          correo_personal: dto.email || null,
          telefono: dto.telefono || null,
        },
        create: {
          id_empleado: bid,
          correo_personal: dto.email || null,
          telefono: dto.telefono || null,
        },
      });

      if (r.banco || dto.cci || dto.numeroCuenta) {
        await tx.usuario_banco.upsert({
          where: { id_empleado: bid },
          update: {
            ...(r.banco ? { id_banco: r.banco.id } : {}),
            cci: dto.cci || null,
            numero_cuenta: dto.numeroCuenta || null,
          },
          create: {
            id_empleado: bid,
            id_banco: r.banco?.id ?? 1,
            cci: dto.cci || null,
            numero_cuenta: dto.numeroCuenta || null,
          },
        });
      }

      // ✅ PRÁCTICAS: upsert si es practicante; si volvió a normal, queda historial
      if (rolId === 4) {
        const ini = dto.practicaInicio
          ? new Date(dto.practicaInicio)
          : new Date();
        const fin = dto.practicaFin
          ? new Date(dto.practicaFin)
          : new Date(new Date(ini).setMonth(ini.getMonth() + 6));

        await tx.usuario_practicante.upsert({
          where: { id_empleado: bid },
          update: {
            institucion: dto.institucion || '—',
            carrera: dto.carrera || '—',
            fecha_inicio: ini,
            fecha_fin: fin,
            id_instituto: r.instituto?.id ?? null,
            id_carrera: r.carrera?.id ?? null,
            id_ciclo: r.ciclo?.id ?? null,
          },
          create: {
            id_empleado: bid,
            institucion: dto.institucion || '—',
            carrera: dto.carrera || '—',
            fecha_inicio: ini,
            fecha_fin: fin,
            id_instituto: r.instituto?.id ?? null,
            id_carrera: r.carrera?.id ?? null,
            id_ciclo: r.ciclo?.id ?? null,
          },
        });
      }

      // ✅ HIJOS: reemplaza todos, conservando DNI previo si el form no lo trae
      if (Array.isArray(dto.hijos)) {
        const previos = await tx.usuario_hijo.findMany({
          where: { id_empleado: bid },
          include: { hijo_documento: { include: { doc_identidad: true } } },
        });
        const prevById = new Map(previos.map((p) => [Number(p.id), p]));
        if (previos.length) {
          await tx.hijo_documento.deleteMany({
            where: { id_hijo: { in: previos.map((p) => p.id) } },
          });
        }
        await tx.usuario_hijo.deleteMany({ where: { id_empleado: bid } });

        for (const h of dto.hijos) {
          const prev = prevById.get(Number(h.id));
          const dniFinal =
            h.dni || prev?.hijo_documento?.[0]?.numero_documento || null;
          const tipoFinal =
            h.tipoDocumento ||
            prev?.hijo_documento?.[0]?.doc_identidad?.nombre ||
            'DNI';

          const hijoCreado = await tx.usuario_hijo.create({
            data: {
              id_empleado: bid,
              nombres: h.nombre || '',
              apellidos: h.apellidos || '',
              fecha_nacimiento:
                h.fechaNacimiento || h.fecha_nacimiento
                  ? new Date(h.fechaNacimiento || h.fecha_nacimiento)
                  : null,
              url_documento: h.urlDocumento || h.url_documento || null,
            } as any,
          });

          if (dniFinal) {
            const docHijo = await tx.doc_identidad.findFirst({
              where: { nombre: tipoFinal },
            });
            await tx.hijo_documento.create({
              data: {
                id_hijo: hijoCreado.id,
                id_doc_identidad: docHijo?.id ?? 1,
                numero_documento: dniFinal,
              },
            });
          }
        }
      }
    });

    return this.mapEmpleado(
      await this.prisma.usuario.findUnique({
        where: { id: bid },
        include: this.includeEmpleado(),
      }),
    );
  }

  async desactivar(id: string) {
    await this.prisma.usuario.update({
      where: { id: BigInt(id) },
      data: { estado: 'inactivo' },
    });
    await this.equiposService.eliminarEquiposDeSupervisor(BigInt(id));
    return { ok: true };
  }

  async reactivar(id: string) {
    const bid = BigInt(id);
    const existe = await this.prisma.usuario.findUnique({ where: { id: bid } });
    if (!existe) throw new NotFoundException('Empleado no encontrado');
    await this.prisma.usuario.update({
      where: { id: bid },
      data: { estado: 'activo' },
    });
    return this.mapEmpleado(
      await this.prisma.usuario.findUnique({
        where: { id: bid },
        include: this.includeEmpleado(),
      }),
    );
  }

  async nombreEmpleado(id: bigint): Promise<string | null> {
    const det = await this.prisma.usuario_detalle.findUnique({
      where: { id_empleado: id },
    });
    if (!det) return null;
    return `${det.nombres ?? ''} ${det.apellidos ?? ''}`.trim() || null;
  }

  async marcarCreadoPorEmail(email: string, idCreador: bigint) {
    if (!email) return { ok: false };
    const nombre = await this.nombreEmpleado(idCreador);
    if (!nombre) return { ok: false };
    const usuario = await this.prisma.usuario.findFirst({
      where: {
        OR: [
          { correo_empresarial: email },
          { usuario_contacto: { correo_personal: email } },
        ],
      },
    });
    if (!usuario) return { ok: false };
    await this.prisma.usuario.update({
      where: { id: usuario.id },
      data: { creado_por: nombre },
    });
    return { ok: true };
  }
}