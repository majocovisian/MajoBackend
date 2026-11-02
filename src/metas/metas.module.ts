import { Module } from '@nestjs/common';
import { MetaController } from './metas.controller';
import { MetaService } from './metas.service';

@Module({
  controllers: [MetaController],
  providers: [MetaService],
})
export class MetaModule {}