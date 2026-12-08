import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { CatalogosGateway } from '../../core/common/catalogos-gateway/catalogos.gateway';
import { CatalogoBaseService } from '../../core/common/catalogo-base/catalogo-base.service';

@Injectable()
export class VentaEntidadBancariaService extends CatalogoBaseService {
  constructor(prisma: PrismaService, gateway: CatalogosGateway) {
    super(prisma, gateway, {
      modelo: 'venta_entidad_bancaria',
      evento: 'venta-entidad-bancaria',
      mensajes: {
        yaExiste: (n) => `El valor '${n}' ya existe.`,
        yaExisteOtro: (n) => `Ya existe otro valor con el nombre '${n}'.`,
        noEncontrado: (id) => `Valor con ID ${id} no encontrado`,
        eliminado: 'Valor eliminado correctamente',
        enUso: 'No se puede eliminar: hay ventas que lo usan. Desactívalo en su lugar.',
      },
    });
  }
}
