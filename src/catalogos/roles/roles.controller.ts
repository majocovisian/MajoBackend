import { Controller } from '@nestjs/common';
import { CatalogoBaseController } from '../../core/common/catalogo-base/catalogo-base.controller';
import { RolesService } from './roles.service';

@Controller('catalogos/roles')
export class RolesController extends CatalogoBaseController {
  constructor(service: RolesService) {
    super(service);
  }
}
