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
      await this.resyncSequences();
    } catch (e: any) {
      console.error('[PrismaService] Error conectando a BD:', e?.message);
    }
  }

  async resyncSequences() {
    try {
      await this.$executeRawUnsafe(`
        DO $$
        DECLARE
            r RECORD;
        BEGIN
            FOR r IN
                SELECT table_name, column_name, sequence_name
                FROM (
                    SELECT
                        table_name,
                        column_name,
                        pg_get_serial_sequence(table_name, column_name) AS sequence_name
                    FROM information_schema.columns
                    WHERE table_schema = 'public'
                ) s
                WHERE sequence_name IS NOT NULL
            LOOP
                EXECUTE format(
                    'SELECT setval(%L, COALESCE((SELECT MAX(%I) FROM %I), 1))',
                    r.sequence_name, r.column_name, r.table_name
                );
            END LOOP;
        END $$;
      `);
      await this.$executeRawUnsafe(`
        SELECT setval(
          pg_get_serial_sequence('chat_mensaje', 'id'),
          GREATEST(
            (SELECT COALESCE(MAX(id), 1) FROM chat_mensaje),
            (SELECT COALESCE(MAX(ultimo_mensaje_leido_id), 1) FROM chat_participante)
          )
        );
      `);
      console.log('[PrismaService] Secuencias de la base de datos resincronizadas automáticamente.');
    } catch (err: any) {
      console.warn('[PrismaService] No se pudieron resincronizar las secuencias:', err?.message);
    }
  }

  async onModuleDestroy() {
    try {
      await this.$disconnect();
    } catch {
    }
    try {
      await this.pool.end();
    } catch {
    }
  }
}
