import { Module } from '@nestjs/common';
import { EstadisticasController } from './estadisticas.controller';
import { EstadisticasService } from './estadisticas.service';
import { EstadisticasGateway } from './estadisticas.gateway';
import { PrismaModule } from '../core/prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [EstadisticasController],
  providers: [EstadisticasService, EstadisticasGateway],
  exports: [EstadisticasService, EstadisticasGateway],
})
export class EstadisticasModule {}
