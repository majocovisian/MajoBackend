import { Module } from '@nestjs/common';
import { ReportesService } from './reportes.service';
import { ReportesController } from './reportes.controller';
import { PrismaService } from '../prisma/prisma.service';
import { EstadisticasModule } from '../estadisticas/estadisticas.module';

@Module({
  imports: [EstadisticasModule],
  controllers: [ReportesController],
  providers: [ReportesService, PrismaService],
  exports: [ReportesService],
})
export class ReportesModule {}
