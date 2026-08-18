import { Module } from '@nestjs/common';
import { FeriadosService } from './feriados.service';
import { FeriadosController } from './feriados.controller';
import { FeriadosGateway } from './feriados.gateway';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [FeriadosController],
  providers: [FeriadosService, FeriadosGateway],
  exports: [FeriadosService, FeriadosGateway],
})
export class FeriadosModule {}
