import { Module } from '@nestjs/common';
import { BancoController } from './banco.controller';
import { BancoService } from './banco.service';
import { CatalogosGatewayModule } from '../../core/common/catalogos-gateway/catalogos-gateway.module';

@Module({
  imports: [CatalogosGatewayModule],
  controllers: [BancoController],
  providers: [BancoService],
  exports: [BancoService],
})
export class BancoModule {}
