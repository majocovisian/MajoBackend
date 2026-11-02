import { Controller } from '@nestjs/common';
import { CatalogoBaseController } from '../../core/common/catalogo-base/catalogo-base.controller';
import { CampanasService } from './campanas.service';

@Controller('catalogos/campanas')
export class CampanasController extends CatalogoBaseController {
  constructor(service: CampanasService) {
    super(service);
  }
}
