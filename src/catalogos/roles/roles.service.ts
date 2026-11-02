import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { CatalogosGateway } from '../../core/common/catalogos-gateway/catalogos.gateway';
import { CatalogoBaseService } from '../../core/common/catalogo-base/catalogo-base.service';

@Injectable()
export class RolesService extends CatalogoBaseService {
  constructor(prisma: PrismaService, gateway: CatalogosGateway) {
    super(prisma, gateway, {
      modelo: 'rol',
      evento: 'roles',
      camposExtra: [{ nombre: 'descripcion', vacio: 'falsy' }],
      mensajes: {
        yaExiste: (n) => `El rol '${n}' ya existe.`,
        yaExisteOtro: (n) => `Ya existe otro rol con el nombre '${n}'.`,
        noEncontrado: (id) => `Rol con ID ${id} no encontrado`,
        eliminado: 'Rol eliminado correctamente',
        enUso: 'No se puede eliminar: hay usuarios asignados a este rol.',
      },
    });
  }
}
