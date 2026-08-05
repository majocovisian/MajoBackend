import { Module } from '@nestjs/common';
import { TareaCategoriaController } from './tarea-categoria.controller';
import { TareaCategoriaService } from './tarea-categoria.service';

@Module({
  controllers: [TareaCategoriaController],
  providers: [TareaCategoriaService],
  exports: [TareaCategoriaService],
})
export class TareaCategoriaModule {}
