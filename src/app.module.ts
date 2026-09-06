import { Module, OnModuleInit } from '@nestjs/common';
import { ScheduleModule, SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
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
import { ReportesModule } from './reportes/reportes.module';
import { EmpleadosModule } from './empleados/empleados.module';
import { RegistrosModule } from './registros/registros.module';
import { CarreraModule } from './catalogos/carrera/carrera.module';
import { InstitutoModule } from './catalogos/instituto/instituto.module';
import { CicloModule } from './catalogos/ciclo/ciclo.module';
import { DistritoModule } from './catalogos/distrito/distrito.module';
import { ChatModule } from './chat/chat.module';
import { NoticiasModule } from './noticias/noticias.module';
import { PracticanteModule } from './practicante/practicante.module';
import { MetaModule } from './meta/meta.module';
import { ChatService } from './chat/chat.service';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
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
  ],
})
export class AppModule implements OnModuleInit {
  constructor(
    private schedulerRegistry: SchedulerRegistry,
    private chatService: ChatService,
  ) {}

  onModuleInit() {
    const job = new CronJob('0 3 * * *', async () => {
      await this.chatService.borrarMensajesAntiguos();
    });
    this.schedulerRegistry.addCronJob('borrarMensajesAntiguos', job);
    job.start();
  }
}
