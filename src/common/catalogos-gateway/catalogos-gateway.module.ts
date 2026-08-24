import { Module } from '@nestjs/common';
import { CatalogosGateway } from './catalogos.gateway';

@Module({
  providers: [CatalogosGateway],
  exports: [CatalogosGateway],
})
export class CatalogosGatewayModule {}
