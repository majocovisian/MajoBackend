import { Module } from '@nestjs/common';
import { BanosService } from './banos.service';
import { BanosController } from './banos.controller';
import { BanoGateway } from './bano.gateway';
import { EstadisticasModule } from '../estadisticas/estadisticas.module';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule, EstadisticasModule],
  controllers: [BanosController],
  providers: [BanosService, BanoGateway],
  exports: [BanosService, BanoGateway],
})
export class BanosModule {}
