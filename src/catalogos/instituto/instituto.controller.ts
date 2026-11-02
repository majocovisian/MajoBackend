import { Controller } from '@nestjs/common';
import { CatalogoBaseController } from '../../core/common/catalogo-base/catalogo-base.controller';
import { InstitutoService } from './instituto.service';

@Controller('catalogos/instituto')
export class InstitutoController extends CatalogoBaseController {
  constructor(service: InstitutoService) {
    super(service);
  }
}
