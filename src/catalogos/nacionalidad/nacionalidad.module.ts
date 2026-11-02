import { Module } from '@nestjs/common';
import { NacionalidadController } from './nacionalidad.controller';
import { NacionalidadService } from './nacionalidad.service';
import { CatalogosGatewayModule } from '../../core/common/catalogos-gateway/catalogos-gateway.module';

@Module({
  imports: [CatalogosGatewayModule],
  controllers: [NacionalidadController],
  providers: [NacionalidadService],
  exports: [NacionalidadService],
})
export class NacionalidadModule {}
