// src/features/recibos/recibos.module.ts
import { Module } from '@nestjs/common';
import { RecibosController } from 'src/recibos/recibos.controller';
import { RecibosService } from 'src/recibos/recibos.service';
import { PrismaService } from 'src/prisma/prisma.service';

@Module({
  controllers: [RecibosController],
  providers: [RecibosService, PrismaService],
  exports: [RecibosService],
})
export class RecibosModule {}
