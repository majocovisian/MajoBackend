import { Module } from '@nestjs/common';
import { ReportesService } from './reportes.service';
import { ReportesController } from './reportes.controller';
import { EstadisticasModule } from '../estadisticas/estadisticas.module';

@Module({
  imports: [EstadisticasModule],
  controllers: [ReportesController],
  providers: [ReportesService],
})
export class ReportesModule {}
