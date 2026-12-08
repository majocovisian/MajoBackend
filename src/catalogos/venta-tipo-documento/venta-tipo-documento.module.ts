import { Module } from '@nestjs/common';
import { VentaTipoDocumentoController } from './venta-tipo-documento.controller';
import { VentaTipoDocumentoService } from './venta-tipo-documento.service';
import { CatalogosGatewayModule } from '../../core/common/catalogos-gateway/catalogos-gateway.module';

@Module({
  imports: [CatalogosGatewayModule],
  controllers: [VentaTipoDocumentoController],
  providers: [VentaTipoDocumentoService],
})
export class VentaTipoDocumentoModule {}
