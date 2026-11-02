import { Controller } from '@nestjs/common';
import { CatalogoBaseController } from '../../core/common/catalogo-base/catalogo-base.controller';
import { CarreraService } from './carrera.service';

@Controller('catalogos/carrera')
export class CarreraController extends CatalogoBaseController {
  constructor(service: CarreraService) {
    super(service);
  }
}
