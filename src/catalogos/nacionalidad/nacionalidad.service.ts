import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { CatalogosGateway } from '../../core/common/catalogos-gateway/catalogos.gateway';
import { CatalogoBaseService } from '../../core/common/catalogo-base/catalogo-base.service';

@Injectable()
export class NacionalidadService extends CatalogoBaseService {
  constructor(prisma: PrismaService, gateway: CatalogosGateway) {
    super(prisma, gateway, {
      modelo: 'nacionalidad',
      evento: 'nacionalidad',
      camposExtra: [{ nombre: 'codigo_iso', vacio: 'falsy' }],
      mensajes: {
        yaExiste: (n) => `La nacionalidad '${n}' ya existe.`,
        yaExisteOtro: (n) =>
          `Ya existe otra nacionalidad con el nombre '${n}'.`,
        noEncontrado: (id) => `Nacionalidad con ID ${id} no encontrada`,
        eliminado: 'Nacionalidad eliminada correctamente',
        enUso: 'No se puede eliminar: hay empleados asignados.',
      },
    });
  }
}
