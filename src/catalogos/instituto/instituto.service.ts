import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { CatalogosGateway } from '../../core/common/catalogos-gateway/catalogos.gateway';
import { CatalogoBaseService } from '../../core/common/catalogo-base/catalogo-base.service';

@Injectable()
export class InstitutoService extends CatalogoBaseService {
  constructor(prisma: PrismaService, gateway: CatalogosGateway) {
    super(prisma, gateway, {
      modelo: 'instituto',
      evento: 'instituto',
      activoEnCreate: true,
      mensajes: {
        yaExiste: (n) => `El instituto '${n}' ya existe.`,
        yaExisteOtro: (n) => `Ya existe otro instituto con el nombre '${n}'.`,
        noEncontrado: (id) => `Instituto con ID ${id} no encontrado`,
        eliminado: 'Instituto eliminado correctamente',
        enUso:
          'No se puede eliminar: hay carreras o practicantes registrados en este instituto.',
      },
    });
  }
}
