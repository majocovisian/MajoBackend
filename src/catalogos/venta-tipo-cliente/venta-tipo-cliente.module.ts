import { Module } from '@nestjs/common';
import { VentaTipoClienteController } from './venta-tipo-cliente.controller';
import { VentaTipoClienteService } from './venta-tipo-cliente.service';
import { CatalogosGatewayModule } from '../../core/common/catalogos-gateway/catalogos-gateway.module';

@Module({
  imports: [CatalogosGatewayModule],
  controllers: [VentaTipoClienteController],
  providers: [VentaTipoClienteService],
})
export class VentaTipoClienteModule {}
