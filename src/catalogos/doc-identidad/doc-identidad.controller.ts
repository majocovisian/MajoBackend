import { Controller } from '@nestjs/common';
import { CatalogoBaseController } from '../../core/common/catalogo-base/catalogo-base.controller';
import { DocIdentidadService } from './doc-identidad.service';

@Controller('catalogos/doc-identidad')
export class DocIdentidadController extends CatalogoBaseController {
  constructor(service: DocIdentidadService) {
    super(service);
  }
}
