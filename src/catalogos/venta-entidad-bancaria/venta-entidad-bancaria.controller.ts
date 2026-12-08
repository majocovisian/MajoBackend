import { Controller } from '@nestjs/common';
import { CatalogoBaseController } from '../../core/common/catalogo-base/catalogo-base.controller';
import { VentaEntidadBancariaService } from './venta-entidad-bancaria.service';

@Controller('catalogos/venta-entidad-bancaria')
export class VentaEntidadBancariaController extends CatalogoBaseController {
  constructor(service: VentaEntidadBancariaService) {
    super(service);
  }
}
