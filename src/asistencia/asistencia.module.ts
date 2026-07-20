// src/asistencia/asistencia.module.ts
import { Module } from '@nestjs/common';
import { AsistenciaController } from 'src/asistencia/asistencia.controller';
import { AsistenciaService } from 'src/asistencia/asistencia.service';
import { PrismaService } from 'src/prisma/prisma.service';

@Module({
  controllers: [AsistenciaController],
  providers: [AsistenciaService, PrismaService],
  exports: [AsistenciaService],
})
export class AsistenciaModule {}
