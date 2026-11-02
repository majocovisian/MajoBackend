import { Module } from '@nestjs/common';
import { PrismaModule } from '../core/prisma/prisma.module';
import { FacturasController } from './facturas.controller';
import { FacturasService } from './facturas.service';
import { FacturasGateway } from './facturas.gateway';

@Module({
  imports: [PrismaModule],
  controllers: [FacturasController],
  providers: [FacturasService, FacturasGateway],
})
export class FacturasModule {}
