import { Module } from '@nestjs/common';
import { EquiposController } from './equipos.controller';
import { EquiposService } from './equipos.service';
import { EquiposGateway } from './equipos.gateway';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [EquiposController],
  providers: [EquiposService, EquiposGateway],
  exports: [EquiposService, EquiposGateway],
})
export class EquiposModule {}
