import { Module } from '@nestjs/common';
import { PrismaModule } from '../core/prisma/prisma.module';
import { EstadisticasModule } from '../estadisticas/estadisticas.module';
import { PracticanteController } from './practicantes.controller';
import { PracticanteService } from './practicantes.service';

@Module({
  imports: [PrismaModule, EstadisticasModule],
  controllers: [PracticanteController],
  providers: [PracticanteService],
})
export class PracticanteModule {}
