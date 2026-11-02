import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { CatalogosGateway } from '../../core/common/catalogos-gateway/catalogos.gateway';
import { CatalogoBaseService } from '../../core/common/catalogo-base/catalogo-base.service';

@Injectable()
export class CarreraService extends CatalogoBaseService {
  constructor(prisma: PrismaService, gateway: CatalogosGateway) {
    super(prisma, gateway, {
      modelo: 'carrera',
      evento: 'carrera',
      activoEnCreate: true,
      mensajes: {
        yaExiste: (n) => `La carrera '${n}' ya existe.`,
        yaExisteOtro: (n) => `Ya existe otra carrera con el nombre '${n}'.`,
        noEncontrado: (id) => `Carrera con ID ${id} no encontrado`,
        eliminado: 'Carrera eliminada correctamente',
        enUso:
          'No se puede eliminar: hay practicantes registrados en esta carrera.',
      },
    });
  }
}
