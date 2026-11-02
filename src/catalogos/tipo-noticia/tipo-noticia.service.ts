import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { CatalogosGateway } from '../../core/common/catalogos-gateway/catalogos.gateway';
import { CatalogoBaseService } from '../../core/common/catalogo-base/catalogo-base.service';

@Injectable()
export class TipoNoticiaService extends CatalogoBaseService {
  constructor(prisma: PrismaService, gateway: CatalogosGateway) {
    super(prisma, gateway, {
      modelo: 'tipo_noticia',
      evento: 'tipo-noticia',
      mensajes: {
        yaExiste: (n) => `El tipo '${n}' ya existe.`,
        yaExisteOtro: (n) => `Ya existe otro tipo con el nombre '${n}'.`,
        noEncontrado: (id) => `Tipo de noticia con ID ${id} no encontrado`,
        eliminado: 'Tipo de noticia eliminado correctamente',
        enUso: 'No se puede eliminar: hay noticias asignadas.',
      },
    });
  }
}
