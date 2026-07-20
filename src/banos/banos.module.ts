// src/banos/banos.module.ts
import { Module } from '@nestjs/common';
import { BanosController } from './banos.controller';
import { BanosService } from './banos.service';
import { PrismaModule } from '../prisma/prisma.module'; // Ajusta la ruta si tu PrismaModule está en otro lugar
import { UpdateBanoDto } from './dto/update-bano.dto';
import { CreateBanoDto } from './dto/create-bano.dto';

@Module({
  imports: [PrismaModule],
  controllers: [BanosController],
  providers: [BanosService],
  exports: [BanosService], // Permite usar este servicio en otros módulos si es necesario
})
export class BanosModule {}
