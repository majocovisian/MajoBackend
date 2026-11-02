import { Controller } from '@nestjs/common';
import { CatalogoBaseController } from '../../core/common/catalogo-base/catalogo-base.controller';
import { TipoEmpleadoService } from './tipo-empleado.service';

@Controller('catalogos/tipo-empleado')
export class TipoEmpleadoController extends CatalogoBaseController {
  constructor(service: TipoEmpleadoService) {
    super(service);
  }
}
