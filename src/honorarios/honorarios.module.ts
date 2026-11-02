import { Module } from '@nestjs/common';
import { HonorariosController } from './honorarios.controller';
import { HonorariosService } from './honorarios.service';
import { HonorariosGateway } from './honorarios.gateway';
import { PrismaModule } from '../core/prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [HonorariosController],
  providers: [HonorariosService, HonorariosGateway],
})
export class HonorariosModule {}
