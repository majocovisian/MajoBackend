import { Module } from '@nestjs/common';
import { TareaCategoriaController } from './tarea-categoria.controller';
import { TareaCategoriaService } from './tarea-categoria.service';
import { CatalogosGatewayModule } from '../../core/common/catalogos-gateway/catalogos-gateway.module';

@Module({
  imports: [CatalogosGatewayModule],
  controllers: [TareaCategoriaController],
  providers: [TareaCategoriaService],
  exports: [TareaCategoriaService],
})
export class TareaCategoriaModule {}
