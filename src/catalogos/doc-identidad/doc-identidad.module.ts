import { Module } from '@nestjs/common';
import { DocIdentidadController } from './doc-identidad.controller';
import { DocIdentidadService } from './doc-identidad.service';
import { CatalogosGatewayModule } from '../../core/common/catalogos-gateway/catalogos-gateway.module';

@Module({
  imports: [CatalogosGatewayModule],
  controllers: [DocIdentidadController],
  providers: [DocIdentidadService],
  exports: [DocIdentidadService],
})
export class DocIdentidadModule {}
