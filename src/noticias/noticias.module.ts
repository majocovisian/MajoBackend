import { Module } from '@nestjs/common';
import { NoticiasController } from './noticias.controller';
import { NoticiasService } from './noticias.service';
import { PrismaModule } from '../core/prisma/prisma.module';
import { NotificacionesGateway } from './noticias.gateway';

@Module({
  imports: [PrismaModule],
  controllers: [NoticiasController],
  providers: [NoticiasService, NotificacionesGateway],
})
export class NoticiasModule { }