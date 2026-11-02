import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { CatalogosGateway } from '../../core/common/catalogos-gateway/catalogos.gateway';
import { CatalogoBaseService } from '../../core/common/catalogo-base/catalogo-base.service';

@Injectable()
export class BancoService extends CatalogoBaseService {
  constructor(prisma: PrismaService, gateway: CatalogosGateway) {
    super(prisma, gateway, {
      modelo: 'banco',
      evento: 'banco',
      camposExtra: [{ nombre: 'codigo', vacio: 'falsy' }],
      mensajes: {
        yaExiste: (n) => `El banco '${n}' ya existe.`,
        yaExisteOtro: (n) => `Ya existe otro banco con el nombre '${n}'.`,
        noEncontrado: (id) => `Banco con ID ${id} no encontrado`,
        eliminado: 'Banco eliminado correctamente',
        enUso: 'No se puede eliminar: hay cuentas bancarias registradas.',
      },
    });
  }
}
