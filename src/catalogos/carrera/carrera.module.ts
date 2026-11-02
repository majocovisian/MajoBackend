import { Module } from '@nestjs/common';
import { CarreraController } from './carrera.controller';
import { CarreraService } from './carrera.service';
import { CatalogosGatewayModule } from '../../core/common/catalogos-gateway/catalogos-gateway.module';

@Module({
  imports: [CatalogosGatewayModule],
  controllers: [CarreraController],
  providers: [CarreraService],
  exports: [CarreraService],
})
export class CarreraModule {}
