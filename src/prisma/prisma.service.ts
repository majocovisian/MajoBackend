/* eslint-disable @typescript-eslint/no-unsafe-assignment */

// src/prisma/prisma.service.ts
import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor() {
    // ConfigModule ya cargó .env globalmente, process.env.DATABASE_URL existe
    const adapter = new PrismaPg({
      connectionString: process.env.DATABASE_URL || '',
    });

    super({ adapter } as any); // 'as any' evita errores de tipos mientras Prisma 7 estabiliza sus defs
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
