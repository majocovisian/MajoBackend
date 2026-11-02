import { Controller } from '@nestjs/common';
import { CatalogoBaseController } from '../../core/common/catalogo-base/catalogo-base.controller';
import { BancoService } from './banco.service';

@Controller('catalogos/banco')
export class BancoController extends CatalogoBaseController {
  constructor(service: BancoService) {
    super(service);
  }
}
