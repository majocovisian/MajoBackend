import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { PracticanteController } from './practicante.controller';
import { PracticanteService } from './practicante.service';

@Module({
  imports: [PrismaModule],
  controllers: [PracticanteController],
  providers: [PracticanteService],
  exports: [PracticanteService],
})
export class PracticanteModule {}
