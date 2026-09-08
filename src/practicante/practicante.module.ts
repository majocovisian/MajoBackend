import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { EstadisticasModule } from '../estadisticas/estadisticas.module';
import { PracticanteController } from './practicante.controller';
import { PracticanteService } from './practicante.service';

@Module({
  imports: [PrismaModule, EstadisticasModule],
  controllers: [PracticanteController],
  providers: [PracticanteService],
  exports: [PracticanteService],
})
export class PracticanteModule {}
