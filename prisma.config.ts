// prisma.config.ts
import { defineConfig } from 'prisma/config';
import dotenv from 'dotenv';

dotenv.config({ path: './.env' });

export default defineConfig({
  schema: './prisma/schema.prisma',
  datasource: {
    // El provider ya está definido en schema.prisma
    // Solo necesitamos pasar la URL aquí
    url: process.env.DATABASE_URL || '',
  },
});
