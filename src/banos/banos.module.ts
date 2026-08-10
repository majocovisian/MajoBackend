// src/banos/banos.module.ts
import { Module } from '@nestjs/common';
import { BanosController } from './banos.controller';
import { BanosService } from './banos.service';
import { PrismaModule } from '../prisma/prisma.module';


@Module({
  imports: [PrismaModule],
  controllers: [BanosController],
  providers: [BanosService],
  exports: [BanosService],
})
export class BanosModule {}
