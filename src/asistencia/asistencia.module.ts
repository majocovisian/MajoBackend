// src/asistencia/asistencia.module.ts
import { Module, forwardRef } from '@nestjs/common';
import { AsistenciaService } from './asistencia.service';
import { AsistenciaController } from './asistencia.controller';
import { AsistenciaGateway } from './asistencia.gateway';
import { BanosModule } from '../banos/banos.module';
import { AuthModule } from '../auth/auth.module';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { EstadisticasModule } from '../estadisticas/estadisticas.module';

@Module({
  imports: [
    forwardRef(() => BanosModule),
    AuthModule,
    EstadisticasModule, // ✅ para inyectar EstadisticasGateway
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET'),
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [AsistenciaController],
  providers: [AsistenciaService, AsistenciaGateway],
  exports: [AsistenciaService],
})
export class AsistenciaModule {}
