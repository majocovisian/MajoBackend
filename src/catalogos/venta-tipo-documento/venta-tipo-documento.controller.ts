import { Controller } from '@nestjs/common';
import { CatalogoBaseController } from '../../core/common/catalogo-base/catalogo-base.controller';
import { VentaTipoDocumentoService } from './venta-tipo-documento.service';

@Controller('catalogos/venta-tipo-documento')
export class VentaTipoDocumentoController extends CatalogoBaseController {
  constructor(service: VentaTipoDocumentoService) {
    super(service);
  }
}
