import { Module } from '@nestjs/common';
import { InstitutoController } from './instituto.controller';
import { InstitutoService } from './instituto.service';
import { CatalogosGatewayModule } from '../../core/common/catalogos-gateway/catalogos-gateway.module';

@Module({
  imports: [CatalogosGatewayModule],
  controllers: [InstitutoController],
  providers: [InstitutoService],
  exports: [InstitutoService],
})
export class InstitutoModule {}
