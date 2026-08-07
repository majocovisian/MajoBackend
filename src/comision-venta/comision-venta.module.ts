import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ComisionVentaController } from './comision-venta.controller';
import { ComisionVentaService } from './comision-venta.service';
import { ComisionGateway } from './comision.gateway';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [
    PrismaModule,
    // Usamos la misma configuración que AuthModule:
    // leemos JWT_SECRET desde las variables de entorno con ConfigService.
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET'),
        signOptions: { expiresIn: '8h' },
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [ComisionVentaController],
  providers: [ComisionVentaService, ComisionGateway],
  exports: [ComisionVentaService, ComisionGateway],
})
export class ComisionVentaModule {}
