import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JustificacionesController } from './justificaciones.controller';
import { JustificacionesService } from './justificaciones.service';
import { JustificacionesGateway } from './justificaciones.gateway';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [
    PrismaModule,
    // Misma configuracion que AuthModule para que el gateway verifique el token con la misma clave
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET'),
        signOptions: { expiresIn: '8h' },
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [JustificacionesController],
  providers: [JustificacionesService, JustificacionesGateway],
  exports: [JustificacionesService],
})
export class JustificacionesModule {}
