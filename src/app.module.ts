// src/app.module.ts
import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UsuariosModule } from './usuarios/usuarios.module';
import { CampanasModule } from './catalogos/campanas/campanas.module';
import { RolesModule } from './catalogos/roles/roles.module';
import { EquiposModule } from './equipos/equipos.module';
import { BanosModule } from './banos/banos.module';
import { AsistenciaModule } from './asistencia/asistencia.module';
import { DocumentosModule } from './documentos/documentos.module';
import { TipoEmpleadoModule } from './catalogos/tipo-empleado/tipo-empleado.module';
import { NacionalidadModule } from './catalogos/nacionalidad/nacionalidad.module';
import { DocIdentidadModule } from './catalogos/doc-identidad/doc-identidad.module';
import { BancoModule } from './catalogos/banco/banco.module';
import { TareaCategoriaModule } from './catalogos/tarea-categoria/tarea-categoria.module';
import { TipoNoticiaModule } from './catalogos/tipo-noticia/tipo-noticia.module';
import { TareasModule } from './tareas/tareas.module';
import { HonorariosModule } from './honorarios/honorarios.module';
import { ComisionVentaModule } from './comision-venta/comision-venta.module';
import { EstadisticasModule } from './estadisticas/estadisticas.module';
import { JustificacionesModule } from './justificaciones/justificaciones.module';
import { HorariosModule } from './horarios/horarios.module';
import { FeriadosModule } from './feriados/feriados.module';
import { FacturasModule } from './facturas/facturas.module';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    // Configuración global de variables de entorno
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),

    // Acceso a base de datos global
    PrismaModule,

    // Módulo de autenticación (incluye guard global interno)
    AuthModule,
    UsuariosModule,
    CampanasModule,
    RolesModule,
    EquiposModule,
    BanosModule,
    AsistenciaModule,
    DocumentosModule,
    TipoEmpleadoModule,
    NacionalidadModule,
    DocIdentidadModule,
    BancoModule,
    TareaCategoriaModule,
    TipoNoticiaModule,
    TareasModule,
    HonorariosModule,
    ComisionVentaModule,
    EstadisticasModule,
    JustificacionesModule,
    HorariosModule,
    FeriadosModule,
    FacturasModule,
  ],
})
export class AppModule {}
