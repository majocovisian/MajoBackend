import { Module } from '@nestjs/common';
import { ComisionVentaController } from './comisiones.controller';
import { ComisionVentaService } from './comisiones.service';
import { ComisionGateway } from './comisiones.gateway';
import { PrismaModule } from '../core/prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [ComisionVentaController],
  providers: [ComisionVentaService, ComisionGateway],
})
export class ComisionVentaModule {}
