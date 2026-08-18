import { Module } from '@nestjs/common';
import { EstadisticasController } from './estadisticas.controller';
import { EstadisticasService } from './estadisticas.service';
import { PrismaModule } from '../prisma/prisma.module';
import { EstadisticasGateway } from './estadisticas.gateway';

// Modulo de estadisticas de asistencia
@Module({
  imports: [PrismaModule],
  controllers: [EstadisticasController],
  providers: [EstadisticasService, EstadisticasGateway],
  exports: [EstadisticasGateway],
})
export class EstadisticasModule {}
