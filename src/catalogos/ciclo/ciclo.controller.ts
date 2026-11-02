import { Controller } from '@nestjs/common';
import { CatalogoBaseController } from '../../core/common/catalogo-base/catalogo-base.controller';
import { CicloService } from './ciclo.service';

@Controller('catalogos/ciclo')
export class CicloController extends CatalogoBaseController {
  constructor(service: CicloService) {
    super(service);
  }
}
