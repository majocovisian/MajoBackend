import { Controller } from '@nestjs/common';
import { CatalogoBaseController } from '../../core/common/catalogo-base/catalogo-base.controller';
import { VentaProvinciaService } from './venta-provincia.service';

@Controller('catalogos/venta-provincia')
export class VentaProvinciaController extends CatalogoBaseController {
  constructor(service: VentaProvinciaService) {
    super(service);
  }
}
