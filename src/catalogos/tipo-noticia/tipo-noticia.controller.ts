import { Controller } from '@nestjs/common';
import { CatalogoBaseController } from '../../core/common/catalogo-base/catalogo-base.controller';
import { TipoNoticiaService } from './tipo-noticia.service';

@Controller('catalogos/tipo-noticia')
export class TipoNoticiaController extends CatalogoBaseController {
  constructor(service: TipoNoticiaService) {
    super(service);
  }
}
