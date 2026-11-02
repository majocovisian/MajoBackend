import { Module } from '@nestjs/common';
import { TipoEmpleadoController } from './tipo-empleado.controller';
import { TipoEmpleadoService } from './tipo-empleado.service';
import { CatalogosGatewayModule } from '../../core/common/catalogos-gateway/catalogos-gateway.module';

@Module({
  imports: [CatalogosGatewayModule],
  controllers: [TipoEmpleadoController],
  providers: [TipoEmpleadoService],
  exports: [TipoEmpleadoService],
})
export class TipoEmpleadoModule {}
