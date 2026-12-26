import { Module } from '@nestjs/common';
import { DocumentosController } from './documentos.controller';
import { DocumentosService } from './documentos.service';
import { DocumentosGateway } from './documentos.gateway';

@Module({
  controllers: [DocumentosController],
  providers: [DocumentosService, DocumentosGateway],
  exports: [DocumentosService],
})
export class DocumentosModule {}
