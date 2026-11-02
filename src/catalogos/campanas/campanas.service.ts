import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { CatalogosGateway } from '../../core/common/catalogos-gateway/catalogos.gateway';
import { CatalogoBaseService } from '../../core/common/catalogo-base/catalogo-base.service';

@Injectable()
export class CampanasService extends CatalogoBaseService {
  constructor(prisma: PrismaService, gateway: CatalogosGateway) {
    super(prisma, gateway, {
      modelo: 'campana',
      evento: 'campanas',
      camposExtra: [{ nombre: 'descripcion', vacio: 'falsy' }],
      mensajes: {
        yaExiste: (n) => `La campaña '${n}' ya existe.`,
        yaExisteOtro: (n) => `Ya existe otra campaña con el nombre '${n}'.`,
        noEncontrado: (id) => `Campaña con ID ${id} no encontrada`,
        eliminado: 'Campaña eliminada correctamente',
        enUso: 'No se puede eliminar: hay equipos asignados a esta campaña.',
      },
    });
  }
}
