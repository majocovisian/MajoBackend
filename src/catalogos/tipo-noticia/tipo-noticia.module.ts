import { Module } from '@nestjs/common';
import { TipoNoticiaController } from './tipo-noticia.controller';
import { TipoNoticiaService } from './tipo-noticia.service';
import { CatalogosGatewayModule } from '../../core/common/catalogos-gateway/catalogos-gateway.module';

@Module({
  imports: [CatalogosGatewayModule],
  controllers: [TipoNoticiaController],
  providers: [TipoNoticiaService],
  exports: [TipoNoticiaService],
})
export class TipoNoticiaModule {}
