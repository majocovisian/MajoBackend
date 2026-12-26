import { Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface DatosNotificacion {
  titulo: string;
  descripcion: string;
  href: string;
}

export async function guardarNotificacion(
  prisma: PrismaService,
  destinatarios: Array<string | number | bigint>,
  datos: DatosNotificacion,
): Promise<void> {
  try {
    const ids = [...new Set(destinatarios.map(String))];
    if (ids.length === 0) return;
    const creado_en = new Date();
    await prisma.notificacion.createMany({
      data: ids.map((id) => ({ id_empleado: BigInt(id), creado_en, ...datos })),
    });
  } catch (error) {
    new Logger('Notificaciones').error('No se pudo guardar la notificación', error as Error);
  }
}
