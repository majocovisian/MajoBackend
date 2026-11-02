import { Module } from '@nestjs/common';
import { CicloController } from './ciclo.controller';
import { CicloService } from './ciclo.service';
import { CatalogosGatewayModule } from '../../core/common/catalogos-gateway/catalogos-gateway.module';

@Module({
  imports: [CatalogosGatewayModule],
  controllers: [CicloController],
  providers: [CicloService],
  exports: [CicloService],
})
export class CicloModule {}
