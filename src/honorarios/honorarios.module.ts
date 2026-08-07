import { Module } from '@nestjs/common';
import { HonorariosController } from './honorarios.controller';
import { HonorariosService } from './honorarios.service';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [HonorariosController],
  providers: [HonorariosService],
})
export class HonorariosModule {}
