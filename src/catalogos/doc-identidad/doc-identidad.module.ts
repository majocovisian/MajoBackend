import { Module } from '@nestjs/common';
import { DocIdentidadController } from './doc-identidad.controller';
import { DocIdentidadService } from './doc-identidad.service';

@Module({
  controllers: [DocIdentidadController],
  providers: [DocIdentidadService],
  exports: [DocIdentidadService],
})
export class DocIdentidadModule {}
