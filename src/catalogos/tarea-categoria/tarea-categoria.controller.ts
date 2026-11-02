import { Controller } from '@nestjs/common';
import { CatalogoBaseController } from '../../core/common/catalogo-base/catalogo-base.controller';
import { TareaCategoriaService } from './tarea-categoria.service';

@Controller('catalogos/tarea-categoria')
export class TareaCategoriaController extends CatalogoBaseController {
  constructor(service: TareaCategoriaService) {
    super(service);
  }
}
