// src/documentos/documentos.module.ts
import { Module } from '@nestjs/common';
import { DocumentosController } from 'src/documentos/documentos.controller';
import { DocumentosService } from 'src/documentos/documentos.service';
import { PrismaService } from 'src/prisma/prisma.service';

@Module({
  controllers: [DocumentosController],
  providers: [DocumentosService, PrismaService],
  exports: [DocumentosService],
})
export class DocumentosModule {}
