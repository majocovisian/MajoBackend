import { Module } from '@nestjs/common';
import { TareasService } from './tareas.service';
import { TareasController } from './tareas.controller';
import { TareasGateway } from './tareas.gateway';
import { PrismaModule } from 'src/prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [TareasController],
  providers: [TareasService, TareasGateway],
  exports: [TareasService],
})
export class TareasModule {}
