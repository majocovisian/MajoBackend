import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { PrismaModule } from './core/prisma/prisma.module';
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
import { VentaTipoClienteModule } from './catalogos/venta-tipo-cliente/venta-tipo-cliente.module';
import { VentaTipoDocumentoModule } from './catalogos/venta-tipo-documento/venta-tipo-documento.module';
import { VentaEntidadBancariaModule } from './catalogos/venta-entidad-bancaria/venta-entidad-bancaria.module';
import { VentaProvinciaModule } from './catalogos/venta-provincia/venta-provincia.module';
import { TareaCategoriaModule } from './catalogos/tarea-categoria/tarea-categoria.module';
import { PlantaModule } from './catalogos/planta/planta.module';
import { TipoNoticiaModule } from './catalogos/tipo-noticia/tipo-noticia.module';
import { TareasModule } from './tareas/tareas.module';
import { HonorariosModule } from './honorarios/honorarios.module';
import { ComisionVentaModule } from './comisiones/comisiones.module';
import { EstadisticasModule } from './estadisticas/estadisticas.module';
import { JustificacionesModule } from './justificaciones/justificaciones.module';
import { HorariosModule } from './horarios/horarios.module';
import { FeriadosModule } from './feriados/feriados.module';
import { FacturasModule } from './facturas/facturas.module';
import { ReportesModule } from './reportes/reportes.module';
import { EmpleadosModule } from './empleados/empleados.module';
import { RegistrosModule } from './registros/registros.module';
import { CarreraModule } from './catalogos/carrera/carrera.module';
import { InstitutoModule } from './catalogos/instituto/instituto.module';
import { CicloModule } from './catalogos/ciclo/ciclo.module';
import { DistritoModule } from './catalogos/distrito/distrito.module';
import { ChatModule } from './chat/chat.module';
import { NoticiasModule } from './noticias/noticias.module';
import { PracticanteModule } from './practicantes/practicantes.module';
import { MetaModule } from './metas/metas.module';
import { BasesModule } from './bases/bases.module';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 300 }]),
    PrismaModule,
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
    VentaTipoClienteModule,
    VentaTipoDocumentoModule,
    VentaEntidadBancariaModule,
    VentaProvinciaModule,
    TareaCategoriaModule,
    TipoNoticiaModule,
    PlantaModule,
    TareasModule,
    HonorariosModule,
    ComisionVentaModule,
    EstadisticasModule,
    JustificacionesModule,
    HorariosModule,
    FeriadosModule,
    FacturasModule,
    ReportesModule,
    EmpleadosModule,
    RegistrosModule,
    CarreraModule,
    InstitutoModule,
    CicloModule,
    DistritoModule,
    ChatModule,
    NoticiasModule,
    PracticanteModule,
    MetaModule,
    BasesModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
