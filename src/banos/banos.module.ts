// src/banos/banos.module.ts
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { BanosService } from './banos.service';
import { BanosController } from './banos.controller';
import { BanoGateway } from './bano.gateway';
import { EstadisticasModule } from '../estadisticas/estadisticas.module';

@Module({
  imports: [
    EstadisticasModule, // ✅ para inyectar EstadisticasGateway (sin ciclo: estadísticas no importa baños)
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET'),
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [BanosController],
  providers: [BanosService, BanoGateway],
  exports: [BanosService],
})
export class BanosModule {}
