import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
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
      usuario_hijo: true,
      usuario_practicante: {          // ✅✅ ahora SÍ: include dentro de la relación
        include: { instituto: true, ciclo: true },
      },
    };
  }

  mapEmpleado(u: any) {
    const det = u.usuario_detalle;
    return {
      id: Number(u.id),
      name: det ? `${det.nombres} ${det.apellidos}`.trim() : u.usuario,
      nombres: det?.nombres ?? '',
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
      numeroCuenta: u.usuario_banco?.numero_cuenta ?? '',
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
        tipoDocumento: h.tipo_documento ?? 'DNI',
        numeroDocumento: h.numero_documento ?? null,
        dni: h.numero_documento ?? null,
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

  async obtenerPassword(id: string) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: BigInt(id) },
      select: { password: true },
    });
    if (!usuario) throw new NotFoundException('Empleado no encontrado');
    return { password: usuario.password };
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
      docRaw,
    ] = await Promise.all([
      this.buscarOCrear(this.prisma.tipo_empleado, dto.cargo),
      dto.horario
        ? this.prisma.horario.findFirst({ where: { nombre: dto.horario } })
        : null,
      this.buscarOCrear(this.prisma.nacionalidad, dto.nacionalidad),
      this.buscarOCrear(this.prisma.distrito, dto.distrito),
      this.buscarOCrear(this.prisma.banco, dto.banco),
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
      this.buscarOCrear(
        this.prisma.doc_identidad,
        dto.tipoDocumento || dto.documentoTipo || 'DNI',
      ),
    ]);

    const doc = docRaw || (await this.prisma.doc_identidad.findFirst());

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

    const numDoc = dto.numeroDocumento || dto.dni;
    if (numDoc) {
      // Verificar si el DNI ya está registrado en otro empleado
      const dniExistente = await tx.usuario_identidad.findUnique({
        where: { numero_documento: numDoc },
      });
      if (dniExistente) {
        throw new BadRequestException(
          `El número de documento "${numDoc}" ya está registrado en otro empleado.`,
        );
      }
      const docId = r.doc?.id ?? (await tx.doc_identidad.findFirst())?.id;
      if (!docId) {
        throw new BadRequestException(
          'No se encontró ningún tipo de documento de identidad configurado.',
        );
      }
      try {
        await tx.usuario_identidad.create({
          data: {
            id_empleado: u.id,
            id_doc_identidad: docId,
            numero_documento: numDoc,
          },
        });
      } catch (err) {
        if (
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === 'P2002'
        ) {
          throw new BadRequestException(
            `El número de documento "${numDoc}" ya está registrado en otro empleado.`,
          );
        }
        throw err;
      }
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
          fecha_inicio: new Date(),
          fecha_fin: dto.practicaFin ? new Date(dto.practicaFin) : null,
          id_instituto: r.instituto?.id ?? null,
          id_carrera: r.carrera?.id ?? null,
          id_ciclo: r.ciclo?.id ?? null,
        },
      });
    }

    // ✅ HIJOS: fecha de nacimiento REAL + foto/PDF
    for (const h of dto.hijos || []) {
      const anio = new Date().getFullYear() - (Number(h.edad) || 0);
      const dniHijo = h.dni || h.numeroDocumento || null;
      const tipoHijo = h.tipoDocumento || 'DNI';
      await tx.usuario_hijo.create({
        data: {
          id_empleado: u.id,
          nombres: h.nombre || '',
          apellidos: h.apellidos || '',
          fecha_nacimiento:
            h.fechaNacimiento || h.fecha_nacimiento
              ? new Date(h.fechaNacimiento || h.fecha_nacimiento)
              : new Date(`${anio}-01-01`),
          url_documento: h.urlDocumento || h.url_documento || null,
          tipo_documento: tipoHijo,
          numero_documento: dniHijo,
        } as any,
      });
    }

    return u;
  }

  async crearDirecto(dto: any, creadoPor: string | null = null) {
    dto.nombres = (dto.nombres || '').trim().toUpperCase();
    dto.apellidos = (dto.apellidos || '').trim().toUpperCase();
    dto.usuarioRed = (dto.usuarioRed || '').trim().toUpperCase();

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
      try {
        await tx.usuario.update({
          where: { id: bid },
          data: {
            usuario: dto.usuarioRed ?? existe.usuario,
            correo_empresarial: dto.email || null,
            ...(dto.password ? { password: dto.password } : {}),
          },
        });
      } catch (err) {
        if (
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === 'P2002'
        ) {
          throw new BadRequestException(
            'El correo empresarial ya está registrado en otro empleado.',
          );
        }
        throw err;
      }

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

      const numDoc = dto.numeroDocumento || dto.dni;
      if (numDoc) {
        // Verificar si el DNI ya está registrado en otro empleado
        const dniExistente = await tx.usuario_identidad.findUnique({
          where: { numero_documento: numDoc },
        });
        if (dniExistente && dniExistente.id_empleado !== bid) {
          throw new BadRequestException(
            `El número de documento "${numDoc}" ya está registrado en otro empleado.`,
          );
        }
        const docId = r.doc?.id ?? (await tx.doc_identidad.findFirst())?.id;
        if (!docId) {
          throw new BadRequestException(
            'No se encontró ningún tipo de documento de identidad configurado.',
          );
        }
        try {
          await tx.usuario_identidad.upsert({
            where: { id_empleado: bid },
            update: {
              id_doc_identidad: docId,
              numero_documento: numDoc,
            },
            create: {
              id_empleado: bid,
              id_doc_identidad: docId,
              numero_documento: numDoc,
            },
          });
        } catch (err) {
          if (
            err instanceof Prisma.PrismaClientKnownRequestError &&
            err.code === 'P2002'
          ) {
            throw new BadRequestException(
              `El número de documento "${numDoc}" ya está registrado en otro empleado.`,
            );
          }
          throw err;
        }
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

      if (r.banco || dto.banco || dto.cci || dto.numeroCuenta) {
        const bancoId = r.banco?.id ?? (await tx.banco.findFirst())?.id;
        if (bancoId) {
          await tx.usuario_banco.upsert({
            where: { id_empleado: bid },
            update: {
              ...(r.banco ? { id_banco: r.banco.id } : {}),
              cci: dto.cci || null,
              numero_cuenta: dto.numeroCuenta || null,
            },
            create: {
              id_empleado: bid,
              id_banco: bancoId,
              cci: dto.cci || null,
              numero_cuenta: dto.numeroCuenta || null,
            },
          });
        }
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
            fecha_fin: dto.practicaFin ? new Date(dto.practicaFin) : null,
            id_instituto: r.instituto?.id ?? null,
            id_carrera: r.carrera?.id ?? null,
            id_ciclo: r.ciclo?.id ?? null,
          },
          create: {
            id_empleado: bid,
            institucion: dto.institucion || '—',
            carrera: dto.carrera || '—',
            fecha_inicio: new Date(),
            fecha_fin: dto.practicaFin ? new Date(dto.practicaFin) : null,
            id_instituto: r.instituto?.id ?? null,
            id_carrera: r.carrera?.id ?? null,
            id_ciclo: r.ciclo?.id ?? null,
          },
        });
      }

      // ✅ HIJOS: reemplaza todos, conservando DNI previo si el form no lo trae
      // ✅ HIJOS: reemplaza todos (borrando primero sus documentos por la FK RESTRICT)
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
            h.dni ||
            h.numeroDocumento ||
            prev?.hijo_documento?.[0]?.numero_documento ||
            null;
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
              tipo_documento: tipoFinal,
              numero_documento: dniFinal,
            } as any,
          });

          // ✅✅ 3) Y su documento (de donde lee mapEmpleado)
          if (dniFinal) {
            const docHijo =
              (await this.buscarOCrear(tx.doc_identidad, tipoFinal || 'DNI')) ??
              (await tx.doc_identidad.findFirst());
            if (docHijo?.id) {
              await tx.hijo_documento.create({
                data: {
                  id_hijo: hijoCreado.id,
                  id_doc_identidad: docHijo.id,
                  numero_documento: dniFinal,
                },
              });
            }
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

  private async buscarOCrear(modelo: any, nombre?: string): Promise<any | null> {
    const n = (nombre ?? '').trim();
    if (!n) return null;
    const encontrado = await modelo.findFirst({ where: { nombre: n } });
    if (encontrado) return encontrado;
    try {
      return await modelo.create({ data: { nombre: n } });
    } catch {
      return null;
    }
  }
}