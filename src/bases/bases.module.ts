import { Module } from '@nestjs/common';
import { BasesController } from './bases.controller';
import { BasesService } from './bases.service';
import { AccesosService } from './tablas/accesos.service';
import { TablasController } from './tablas/tablas.controller';
import { TablasService } from './tablas/tablas.service';
import { VentaFormularioController } from './venta-formulario.controller';
import { VentaFormularioService } from './venta-formulario.service';
import { VentasGateway } from './ventas.gateway';

@Module({
  controllers: [BasesController, VentaFormularioController, TablasController],
  providers: [
    AccesosService,
    BasesService,
    TablasService,
    VentaFormularioService,
    VentasGateway,
  ],
})
export class BasesModule {}
