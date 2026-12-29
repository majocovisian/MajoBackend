import { Module } from '@nestjs/common';
import { BasesController } from './bases.controller';
import { BasesService } from './bases.service';
import {
  EstadosController,
  SeguimientosController,
} from './catalogo-color.controller';
import { EstadosService, SeguimientosService } from './catalogo-color.service';
import { AccesosService } from './tablas/accesos.service';
import { PlantillasController } from './tablas/plantillas.controller';
import { PlantillasService } from './tablas/plantillas.service';
import { TablasController } from './tablas/tablas.controller';
import { TablasService } from './tablas/tablas.service';
import { VentaFormularioController } from './venta-formulario.controller';
import { VentaFormularioService } from './venta-formulario.service';
import { VendedoresVodafoneController } from './vendedores-vodafone.controller';
import { VendedoresVodafoneService } from './vendedores-vodafone.service';
import { VentasGateway } from './ventas.gateway';

@Module({
  controllers: [
    EstadosController,
    SeguimientosController,
    BasesController,
    VentaFormularioController,
    PlantillasController,
    TablasController,
    VendedoresVodafoneController,
  ],
  providers: [
    AccesosService,
    BasesService,
    EstadosService,
    SeguimientosService,
    PlantillasService,
    TablasService,
    VendedoresVodafoneService,
    VentaFormularioService,
    VentasGateway,
  ],
})
export class BasesModule {}
