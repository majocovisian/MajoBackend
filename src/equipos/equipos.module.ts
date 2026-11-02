import { Module } from '@nestjs/common';
import { EquiposController } from './equipos.controller';
import { EquiposService } from './equipos.service';
import { EquiposGateway } from './equipos.gateway';
import { PrismaModule } from '../core/prisma/prisma.module';
import { EstadisticasModule } from '../estadisticas/estadisticas.module';

@Module({
  imports: [PrismaModule, EstadisticasModule],
  controllers: [EquiposController],
  providers: [EquiposService, EquiposGateway],
  exports: [EquiposService],
})
export class EquiposModule {}
