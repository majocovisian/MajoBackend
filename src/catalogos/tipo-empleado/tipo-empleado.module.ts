import { Module } from '@nestjs/common';
import { TipoEmpleadoController } from './tipo-empleado.controller';
import { TipoEmpleadoService } from './tipo-empleado.service';

@Module({
  controllers: [TipoEmpleadoController],
  providers: [TipoEmpleadoService],
  exports: [TipoEmpleadoService],
})
export class TipoEmpleadoModule {}
