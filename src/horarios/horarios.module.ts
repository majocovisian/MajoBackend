// src/modules/horarios/horarios.module.ts
import { Module } from '@nestjs/common';
import { HorariosService } from './horarios.service';
import { HorariosController } from './horarios.controller';
import { HorariosGateway } from './horarios.gateway';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [HorariosController],
  providers: [HorariosService, HorariosGateway],
  exports: [HorariosService, HorariosGateway],
})
export class HorariosModule {}
