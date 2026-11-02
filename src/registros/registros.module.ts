import { Module } from '@nestjs/common';
import { PrismaModule } from '../core/prisma/prisma.module';
import { EmpleadosModule } from '../empleados/empleados.module';
import { RegistrosController } from './registros.controller';
import { RegistrosService } from './registros.service';
import { RegistrosGateway } from './registros.gateway';

@Module({
  imports: [PrismaModule, EmpleadosModule],
  controllers: [RegistrosController],
  providers: [RegistrosService, RegistrosGateway],
})
export class RegistrosModule {}
