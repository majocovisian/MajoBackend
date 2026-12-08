import { Module } from '@nestjs/common';
import { BasesController } from './bases.controller';
import { BasesService } from './bases.service';
import { VentaFormularioController } from './venta-formulario.controller';
import { VentaFormularioService } from './venta-formulario.service';
import { VentasGateway } from './ventas.gateway';

@Module({
  controllers: [BasesController, VentaFormularioController],
  providers: [BasesService, VentaFormularioService, VentasGateway],
})
export class BasesModule {}
