import { Controller } from '@nestjs/common';
import { CatalogoBaseController } from '../../core/common/catalogo-base/catalogo-base.controller';
import { NacionalidadService } from './nacionalidad.service';

@Controller('catalogos/nacionalidad')
export class NacionalidadController extends CatalogoBaseController {
  constructor(service: NacionalidadService) {
    super(service);
  }
}
