import { Module } from '@nestjs/common';
import { VentaProvinciaController } from './venta-provincia.controller';
import { VentaProvinciaService } from './venta-provincia.service';
import { CatalogosGatewayModule } from '../../core/common/catalogos-gateway/catalogos-gateway.module';

@Module({
  imports: [CatalogosGatewayModule],
  controllers: [VentaProvinciaController],
  providers: [VentaProvinciaService],
})
export class VentaProvinciaModule {}
