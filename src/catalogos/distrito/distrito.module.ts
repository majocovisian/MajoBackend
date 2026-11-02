import { Module } from '@nestjs/common';
import { DistritoController } from './distrito.controller';
import { DistritoService } from './distrito.service';
import { CatalogosGatewayModule } from '../../core/common/catalogos-gateway/catalogos-gateway.module';

@Module({
  imports: [CatalogosGatewayModule],
  controllers: [DistritoController],
  providers: [DistritoService],
  exports: [DistritoService],
})
export class DistritoModule {}
