import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RegistrosGateway } from './registros.gateway';
import { EmpleadosService } from '../empleados/empleados.service';

const CLAVE_CODIGO = 'codigo_registro';
const LIMITE_USOS = 25;

@Injectable()
export class RegistrosService {
  constructor(
    private prisma: PrismaService,
    private gateway: RegistrosGateway,
    private empleados: EmpleadosService,
  ) {}

  private hoy(): string {
    const n = new Date();
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
  }

  private randomCodigo(): string {
    const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    let s = '';
    for (let i = 0; i < 6; i++)
      s += chars[Math.floor(Math.random() * chars.length)];
    return `MAJO-${s}`;
  }

  private async leerCodigo(): Promise<any | null> {
    const row = await this.prisma.configuracion.findUnique({
      where: { clave: CLAVE_CODIGO },
    });
    if (!row) return null;
    try {
      return JSON.parse(row.valor);
    } catch {
      return null;
    }
  }

  private async guardarCodigo(data: any) {
    await this.prisma.configuracion.upsert({
      where: { clave: CLAVE_CODIGO },
      update: { valor: JSON.stringify(data), actualizado_en: new Date() },
      create: {
        clave: CLAVE_CODIGO,
        valor: JSON.stringify(data),
        descripcion: 'Código diario de registro',
      },
    });
  }

  private mapCodigo(d: any) {
    return {
      codigo: d.codigo,
      fecha: d.fecha,
      generadoPor: d.generadoPor || 'Sistema',
      usos: d.usos ?? 0,
      limiteUsos: LIMITE_USOS,
      expiraEn: `${d.fecha} 23:59`,
      activo: d.fecha === this.hoy(),
    };
  }

  async codigoVigente() {
    let d = await this.leerCodigo();
    if (!d || d.fecha !== this.hoy()) {
      d = {
        codigo: this.randomCodigo(),
        fecha: this.hoy(),
        usos: 0,
        generadoPor: 'Sistema',
      };
      await this.guardarCodigo(d);
    }
    return this.mapCodigo(d);
  }

  async generarHoy(generadoPor = 'Administrador') {
    const d = {
      codigo: this.randomCodigo(),
      fecha: this.hoy(),
      usos: 0,
      generadoPor,
    };
    await this.guardarCodigo(d);
    this.gateway.notificar('solicitudes_cambio', {});
    return this.mapCodigo(d);
  }

  async registrar(dto: any) {
    dto.nombres = (dto.nombres || '').trim().toUpperCase();
    dto.apellidos = (dto.apellidos || '').trim().toUpperCase();
    dto.usuarioRed = (dto.usuarioRed || '').trim().toUpperCase();

    const vigente = await this.leerCodigo();
    if (
      !vigente ||
      vigente.fecha !== this.hoy() ||
      (dto.codigo || '').trim() !== vigente.codigo
    )
      throw new BadRequestException('Código de verificación inválido');

    if ((vigente.usos ?? 0) >= LIMITE_USOS)
      throw new BadRequestException(
        'El código alcanzó su límite de usos por hoy',
      );

    if (
      await this.prisma.usuario.findUnique({
        where: { usuario: dto.usuarioRed },
      })
    )
      throw new BadRequestException('El usuario de red ya existe');

    if (
      dto.numeroDocumento &&
      (await this.prisma.usuario_identidad.findUnique({
        where: { numero_documento: dto.numeroDocumento },
      }))
    )
      throw new BadRequestException(
        'El número de documento ya está registrado',
      );

    await this.prisma.$transaction(async (tx) => {
      await this.empleados.crearUsuarioCompleto(tx, dto, 'pendiente', 'codigo');
      await this.guardarCodigo({ ...vigente, usos: (vigente.usos ?? 0) + 1 });
    });

    this.gateway.notificar('solicitud_nueva', {
      nombre: `${dto.nombres} ${dto.apellidos}`,
    });
    this.gateway.notificar('solicitudes_cambio', {});
    return { ok: true };
  }

  private mapSolicitud(u: any) {
    const det = u.usuario_detalle;
    const estados: any = {
      pendiente: 'Pendiente',
      rechazado: 'Rechazado',
      activo: 'Aprobado',
    };
    return {
      id: Number(u.id),
      codigoUsado: u.codigo_usado || '',
      nombres: det?.nombres ?? '',
      apellidos: det?.apellidos ?? '',
      email: u.usuario_contacto?.correo_personal || u.correo_empresarial || '',
      telefono: u.usuario_contacto?.telefono || '',
      dni: u.usuario_identidad?.numero_documento || '',
      cargoSolicitado: det?.tipo_empleado?.nombre || '—',
      horarioSolicitado: det?.horario?.nombre || '—',
      fechaSolicitud: u.creado_en
        ? new Date(u.creado_en).toISOString().slice(0, 16).replace('T', ' ')
        : '',
      estado: estados[u.estado] || u.estado,
      observacion: u.motivo_rechazo || undefined,
    };
  }

  async solicitudes() {
    const rows = await this.prisma.usuario.findMany({
      where: { origen: 'codigo' },
      include: {
        usuario_detalle: { include: { tipo_empleado: true, horario: true } },
        usuario_contacto: true,
        usuario_identidad: true,
      },
      orderBy: { creado_en: 'desc' },
    });
    return rows.map((r) => this.mapSolicitud(r));
  }

  async aprobar(id: string) {
    await this.prisma.usuario.update({
      where: { id: BigInt(id) },
      data: { estado: 'activo', fecha_respuesta: new Date() },
    });
    this.gateway.notificar('solicitudes_cambio', {});
    this.gateway.notificar('empleados_cambio', { action: 'aprobado' });
    return { ok: true };
  }

  async rechazar(id: string, motivo?: string) {
    await this.prisma.usuario.update({
      where: { id: BigInt(id) },
      data: {
        estado: 'rechazado',
        motivo_rechazo: motivo || 'Rechazado por administración.',
        fecha_respuesta: new Date(),
      },
    });
    this.gateway.notificar('solicitudes_cambio', {});
    return { ok: true };
  }

  async borrarUsuario(id: string) {
    const bid = BigInt(id);
    if (!(await this.prisma.usuario.findUnique({ where: { id: bid } })))
      throw new NotFoundException('Usuario no encontrado');

    // ✅ Transacción interactiva en vez del array-batch: mismo resultado,
    // pero evita que Prisma dispare varias sentencias seguidas sobre la
    // misma conexión reservada (fuente típica del warning de pg "client is
    // already executing a query").
    await this.prisma.$transaction(async (tx) => {
      await tx.usuario_hijo.deleteMany({ where: { id_empleado: bid } });
      await tx.usuario_practicante.deleteMany({ where: { id_empleado: bid } });
      await tx.usuario_banco.deleteMany({ where: { id_empleado: bid } });
      await tx.usuario_contacto.deleteMany({ where: { id_empleado: bid } });
      await tx.usuario_identidad.deleteMany({ where: { id_empleado: bid } });
      await tx.usuario_detalle.deleteMany({ where: { id_empleado: bid } });
      await tx.usuario.delete({ where: { id: bid } });
    });

    this.gateway.notificar('solicitudes_cambio', {});
    this.gateway.notificar('empleados_cambio', { action: 'borrado' });
    return { ok: true };
  }

  async checkEmail(email: string) {
    const [empresarial, personal] = await Promise.all([
      this.prisma.usuario.findFirst({
        where: { correo_empresarial: { equals: email, mode: 'insensitive' } },
      }),
      this.prisma.usuario_contacto.findFirst({
        where: { correo_personal: { equals: email, mode: 'insensitive' } },
      }),
    ]);
    return { disponible: !empresarial && !personal };
  }
}
