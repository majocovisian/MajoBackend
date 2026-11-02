import { Controller } from '@nestjs/common';
import { CatalogoBaseController } from '../../core/common/catalogo-base/catalogo-base.controller';
import { DistritoService } from './distrito.service';

@Controller('catalogos/distrito')
export class DistritoController extends CatalogoBaseController {
  constructor(service: DistritoService) {
    super(service);
  }
}
