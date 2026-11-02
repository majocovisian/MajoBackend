import { Controller } from '@nestjs/common';
import { CatalogoBaseController } from '../../core/common/catalogo-base/catalogo-base.controller';
import { PlantaService } from './planta.service';

@Controller('catalogos/planta')
export class PlantaController extends CatalogoBaseController {
  constructor(service: PlantaService) {
    super(service);
  }
}
