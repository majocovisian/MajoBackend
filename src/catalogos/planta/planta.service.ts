import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { CatalogosGateway } from '../../core/common/catalogos-gateway/catalogos.gateway';
import { CatalogoBaseService } from '../../core/common/catalogo-base/catalogo-base.service';

@Injectable()
export class PlantaService extends CatalogoBaseService {
  constructor(prisma: PrismaService, gateway: CatalogosGateway) {
    super(prisma, gateway, {
      modelo: 'planta',
      evento: 'planta',
      mensajes: {
        yaExiste: (n) => `La planta '${n}' ya existe.`,
        yaExisteOtro: (n) => `Ya existe otra planta con el nombre '${n}'.`,
        noEncontrado: (id) => `Planta con ID ${id} no encontrado`,
        eliminado: 'Planta eliminado correctamente',
        enUso: 'No se puede eliminar: hay baños asignados.',
      },
    });
  }
}
