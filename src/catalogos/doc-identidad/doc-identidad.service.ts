import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { CatalogosGateway } from '../../core/common/catalogos-gateway/catalogos.gateway';
import { CatalogoBaseService } from '../../core/common/catalogo-base/catalogo-base.service';

@Injectable()
export class DocIdentidadService extends CatalogoBaseService {
  constructor(prisma: PrismaService, gateway: CatalogosGateway) {
    super(prisma, gateway, {
      modelo: 'doc_identidad',
      evento: 'doc-identidad',
      camposExtra: [{ nombre: 'cantidad_caracteres', vacio: 'nullish' }],
      mensajes: {
        yaExiste: (n) => `El documento '${n}' ya existe.`,
        yaExisteOtro: (n) => `Ya existe otro documento con el nombre '${n}'.`,
        noEncontrado: (id) =>
          `Documento de identidad con ID ${id} no encontrado`,
        eliminado: 'Documento de identidad eliminado correctamente',
        enUso: 'No se puede eliminar: hay identidades registradas.',
      },
    });
  }
}
