import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { CatalogosGateway } from '../../core/common/catalogos-gateway/catalogos.gateway';
import { CatalogoBaseService } from '../../core/common/catalogo-base/catalogo-base.service';

@Injectable()
export class DistritoService extends CatalogoBaseService {
  constructor(prisma: PrismaService, gateway: CatalogosGateway) {
    super(prisma, gateway, {
      modelo: 'distrito',
      evento: 'distrito',
      activoEnCreate: true,
      mensajes: {
        yaExiste: (n) => `El distrito '${n}' ya existe.`,
        yaExisteOtro: (n) => `Ya existe otro distrito con el nombre '${n}'.`,
        noEncontrado: (id) => `Distrito con ID ${id} no encontrado`,
        eliminado: 'Distrito eliminado correctamente',
        enUso:
          'No se puede eliminar: hay usuarios registrados en este distrito.',
      },
    });
  }
}
