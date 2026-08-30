import { Module } from '@nestjs/common';
import { JustificacionesController } from './justificaciones.controller';
import { JustificacionesService } from './justificaciones.service';
import { JustificacionesGateway } from './justificaciones.gateway';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [JustificacionesController],
  providers: [JustificacionesService, JustificacionesGateway],
  exports: [JustificacionesService, JustificacionesGateway],
})
export class JustificacionesModule {}
