import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private pool: Pool;

  constructor() {
    const pool = new Pool({
      connectionString: process.env.DATABASE_URL || '',
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });

    pool.on('error', (err) => {
      if (err.message?.includes('pool after calling end')) return;
      console.warn('[PrismaService] pg pool warning:', err.message);
    });

    const adapter = new PrismaPg(pool);
    super({ adapter } as any);
    this.pool = pool;
  }

  async onModuleInit() {
    try {
      await this.$connect();
    } catch (e: any) {
      console.error('[PrismaService] Error conectando a BD:', e?.message);
    }
  }

  async onModuleDestroy() {
    try {
      await this.$disconnect();
    } catch {
      // Ignorar errores de desconexión
    }
    try {
      await this.pool.end();
    } catch {
      // Ignorar cierres del pool durante el reinicio de NestJS watch
    }
  }
}
