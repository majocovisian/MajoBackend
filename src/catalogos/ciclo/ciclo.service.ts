import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { CatalogosGateway } from '../../core/common/catalogos-gateway/catalogos.gateway';
import { CatalogoBaseService } from '../../core/common/catalogo-base/catalogo-base.service';

@Injectable()
export class CicloService extends CatalogoBaseService {
  constructor(prisma: PrismaService, gateway: CatalogosGateway) {
    super(prisma, gateway, {
      modelo: 'ciclo',
      evento: 'ciclo',
      activoEnCreate: true,
      mensajes: {
        yaExiste: (n) => `El ciclo '${n}' ya existe.`,
        yaExisteOtro: (n) => `Ya existe otro ciclo con el nombre '${n}'.`,
        noEncontrado: (id) => `Ciclo con ID ${id} no encontrado`,
        eliminado: 'Ciclo eliminado correctamente',
        enUso:
          'No se puede eliminar: hay practicantes registrados en este ciclo.',
      },
    });
  }
}
