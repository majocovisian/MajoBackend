import { Controller } from '@nestjs/common';
import { CatalogoBaseController } from '../../core/common/catalogo-base/catalogo-base.controller';
import { VentaTipoClienteService } from './venta-tipo-cliente.service';

@Controller('catalogos/venta-tipo-cliente')
export class VentaTipoClienteController extends CatalogoBaseController {
  constructor(service: VentaTipoClienteService) {
    super(service);
  }
}
