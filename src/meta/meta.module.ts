import { Module } from '@nestjs/common';
import { MetaController } from './meta.controller';
import { MetaService } from './meta.service';
import { PrismaService } from '../prisma/prisma.service';

@Module({
  controllers: [MetaController],
  providers: [MetaService, PrismaService],
  exports: [MetaService],
})
export class MetaModule {}