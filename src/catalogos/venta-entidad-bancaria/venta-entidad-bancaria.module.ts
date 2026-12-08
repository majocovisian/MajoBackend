import { Module } from '@nestjs/common';
import { VentaEntidadBancariaController } from './venta-entidad-bancaria.controller';
import { VentaEntidadBancariaService } from './venta-entidad-bancaria.service';
import { CatalogosGatewayModule } from '../../core/common/catalogos-gateway/catalogos-gateway.module';

@Module({
  imports: [CatalogosGatewayModule],
  controllers: [VentaEntidadBancariaController],
  providers: [VentaEntidadBancariaService],
})
export class VentaEntidadBancariaModule {}
