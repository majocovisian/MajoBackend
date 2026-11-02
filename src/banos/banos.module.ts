import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { BanosService } from './banos.service';
import { BanosController } from './banos.controller';
import { BanoGateway } from './banos.gateway';
import { EstadisticasModule } from '../estadisticas/estadisticas.module';
import { PrismaModule } from '../core/prisma/prisma.module';

@Module({
  imports: [
    PrismaModule,
    EstadisticasModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (cfg: ConfigService) => ({
        secret: cfg.get<string>('JWT_SECRET'),
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [BanosController],
  providers: [BanosService, BanoGateway],
})
export class BanosModule {}
