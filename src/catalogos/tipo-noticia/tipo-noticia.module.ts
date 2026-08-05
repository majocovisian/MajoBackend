import { Module } from '@nestjs/common';
import { TipoNoticiaController } from './tipo-noticia.controller';
import { TipoNoticiaService } from './tipo-noticia.service';

@Module({
  controllers: [TipoNoticiaController],
  providers: [TipoNoticiaService],
  exports: [TipoNoticiaService],
})
export class TipoNoticiaModule {}
