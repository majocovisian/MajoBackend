// src/main.ts
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import { join } from 'path';
import { json, urlencoded } from 'express';
import helmet from 'helmet';

(BigInt.prototype as any).toJSON = function () {
  return this.toString();
};

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  app.enableShutdownHooks();
  app.set('trust proxy', 1);

  const bodyLimit = process.env.BODY_LIMIT ?? '10mb';
  app.use(json({ limit: bodyLimit }));
  app.use(urlencoded({ limit: bodyLimit, extended: true }));

  app.use(cookieParser());

  // crossOriginResourcePolicy en 'cross-origin' porque el frontend (otro
  // origen) carga imágenes/audios de /uploads en <img>/<audio> - el default
  // de helmet ('same-origin') los bloquearía silenciosamente.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

  app.set('etag', false);

  app.use((req, res, next) => {
    if (req.path.includes('/auth/')) {
      res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.set('Pragma', 'no-cache');
      res.set('Expires', '0');
    }
    next();
  });

  app.setGlobalPrefix('api', {
    exclude: ['/uploads/(.*)'],
  });

  // Configuración de CORS Robusta
  const rawOrigins = process.env.CORS_ORIGINS ?? 'https://api.majocovisian.es,https://app.majocovisian.es';
  const allowedOrigins = rawOrigins.split(',').map((o) => o.trim()).filter(Boolean);

  app.enableCors({
    origin: (origin, callback) => {
      // Permite peticiones sin origen (como Postman/ThunderClient/curl) o si está en la lista permitida
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept'],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.useStaticAssets(join(process.cwd(), 'uploads'), {
    prefix: '/uploads',
  });

  const port = process.env.PORT ?? 3000;
  await app.listen(port);
  console.log("🚀 Backend corriendo en: http://localhost:${port}/api");
}
bootstrap();
