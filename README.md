# Majo Backend

API y servidor en tiempo real del sistema de gestión de asistencia Majo.

## Resumen

- Framework: NestJS 11.
- Lenguaje: TypeScript.
- Runtime: Node.js.
- Base de datos: PostgreSQL 16.
- ORM y cliente de datos: Prisma 7 con `@prisma/adapter-pg`.
- API HTTP: Express mediante `@nestjs/platform-express`.
- Tiempo real: Socket.IO mediante gateways de NestJS.
- Autenticación: JWT y Passport, con soporte para cookie y `Authorization: Bearer`.
- Archivos: Multer y almacenamiento local en `uploads/`.
- Tareas programadas: `@nestjs/schedule` y `cron`.

## Arquitectura

El backend está organizado por dominios funcionales. Cada dominio suele contener módulo, controlador, servicio, DTOs y, cuando necesita tiempo real, un gateway.

```mermaid
flowchart LR
    Frontend[Next.js Frontend] -->|HTTP /api| API[NestJS API]
    Frontend -->|Socket.IO| WS[Gateways WebSocket]
    API --> Auth[JWT / Passport]
    API --> Prisma[PrismaService]
    WS --> Prisma
    Prisma --> DB[(PostgreSQL)]
    API --> Uploads[(uploads/)]
```

### Punto de entrada

- `src/main.ts`: crea la aplicación, configura CORS, cookies, validación global, límites de cuerpo, archivos estáticos y el prefijo `/api`.
- `src/app.module.ts`: registra módulos de negocio, Prisma, configuración, scheduler y el cron de limpieza del chat.
- `src/app.controller.ts`: rutas base y `GET /api/health`.

### Módulos principales

- `auth`: login, registro, JWT, Passport, guards y estrategias.
- `usuarios`: usuarios, perfiles, fotos y permisos.
- `empleados`: gestión de empleados y datos laborales.
- `asistencia`: entradas, salidas, reportes y eventos en tiempo real.
- `banos`: control de uso de baños y límites diarios.
- `horarios`: horarios laborales y días de trabajo.
- `feriados`: feriados y calendario.
- `estadisticas`: métricas y reportes de asistencia.
- `registros`: registros relacionados con autenticación y asistencia.
- `practicante`: flujo de practicantes.
- `equipos`: equipos, supervisores y miembros.
- `comisiones`: comisiones y eventos de ventas.
- `facturas`: facturas y archivos asociados.
- `honorarios`: recibos y documentos de honorarios.
- `documentos`: documentos, uploads y descargas ZIP.
- `tareas`: tareas, evidencias, comentarios e historial.
- `justificaciones`: solicitudes y documentos justificativos.
- `noticias`: anuncios y chistes.
- `chat`: conversaciones, mensajes, adjuntos, reacciones y permisos.
- `reportes`: generación de reportes.
- `catalogos`: bancos, campañas, carreras, ciclos, distritos, documentos de identidad, institutos, nacionalidades, roles, categorías de tareas, tipos de empleado y tipos de noticia.
- `meta`: endpoints auxiliares y metadatos.
- `core/common`: decoradores, utilidades y gateways compartidos (junto a `core/prisma` y `core/config`).

## API HTTP

Todas las rutas HTTP usan el prefijo global `/api`.

Ejemplos de grupos de rutas:

- `/api/auth`
- `/api/usuarios`
- `/api/empleados`
- `/api/asistencia`
- `/api/banos`
- `/api/chat`
- `/api/documentos`
- `/api/facturas`
- `/api/honorarios`
- `/api/noticias`
- `/api/tareas`
- `/api/reportes`
- `/api/estadisticas`

Ruta pública de salud:

```http
GET /api/health
```

Respuesta esperada:

```json
{
  "status": "ok",
  "timestamp": "2026-09-07T00:00:00.000Z"
}
```

## Autenticación y autorización

- El guard global `JwtAuthGuard` protege las rutas por defecto.
- Las rutas públicas usan el decorador `@Public()`.
- El token puede recibirse como `Authorization: Bearer <token>` o desde la cookie `token`.
- `JwtStrategy` valida `JWT_SECRET`, expiración y los campos principales del payload.
- Los roles y permisos se controlan en guards, decoradores y servicios de cada dominio.

## WebSockets

Los gateways de Socket.IO permiten actualizar asistencia, baños, catálogos, equipos, estadísticas, horarios, feriados, comisiones, honorarios, justificaciones, tareas, perfiles, noticias y chat sin recargar la página.

En producción, el proxy inverso debe conservar estos headers:

```nginx
proxy_set_header Upgrade $http_upgrade;
proxy_set_header Connection "upgrade";
```

El origen permitido se configura con `CORS_ORIGINS` y `FRONTEND_URL`.

## Base de datos

- Esquema: `prisma/schema.prisma`.
- Configuración Prisma: `prisma.config.ts`.
- Servicio de conexión: `src/core/prisma/prisma.service.ts`.
- Adaptador: PostgreSQL mediante `PrismaPg`.
- Actualmente no existe `prisma/migrations/`; el primer despliegue usa `npx prisma db push`.

Para producción futura se recomienda crear una línea base de migraciones y usar:

```bash
npx prisma migrate deploy
```

## Archivos y uploads

Los archivos se almacenan en `MajoBackend/uploads/` y se sirven como recursos estáticos bajo `/uploads`.

Los dominios que reciben archivos usan límites específicos mediante Multer. Hay límites de 5 MB, 10 MB y 25 MB según el módulo. El límite general de JSON y URL-encoded se configura con `BODY_LIMIT`.

La carpeta `uploads/` debe incluirse en los respaldos del VPS.

## Variables de entorno

Copiar `.env.example` como `.env` y cambiar los valores:

| Variable | Uso |
|---|---|
| `DATABASE_URL` | Conexión PostgreSQL usada por Prisma. |
| `JWT_SECRET` | Secreto para firmar y validar JWT. Debe ser largo y aleatorio. |
| `PORT` | Puerto interno del backend, normalmente `3000`. |
| `CORS_ORIGINS` | Lista separada por comas de orígenes frontend permitidos. |
| `FRONTEND_URL` | Origen principal usado por gateways de noticias. |
| `BODY_LIMIT` | Límite de JSON y formularios, por ejemplo `10mb`. |
| `POSTGRES_DB` | Nombre de la base usada por Docker Compose. |
| `POSTGRES_USER` | Usuario PostgreSQL usado por Docker Compose. |
| `POSTGRES_PASSWORD` | Contraseña PostgreSQL usada por Docker Compose. |

No subir `.env` al repositorio.

## Instalación local

```bash
npm install
npx prisma generate
npm run start:dev
```

El servidor queda normalmente en `http://localhost:3000`.

## Comandos

```bash
npm run build          # Compila a dist/
npm run start          # Arranque Nest normal
npm run start:dev      # Desarrollo con watch
npm run start:debug    # Desarrollo con inspector
npm run start:prod     # Ejecuta dist/main.js
npm run lint           # ESLint con corrección automática
npm run format         # Prettier
npm test               # Pruebas unitarias
npm run test:cov       # Pruebas con cobertura
npm run test:e2e       # Pruebas e2e
```

## PostgreSQL local o VPS

```bash
cd majo_covisians
docker compose --env-file ../.env up -d
```

El compose publica PostgreSQL solo en `127.0.0.1:5432`; no debe exponerse directamente a Internet.

## Producción

El procedimiento completo está en `../DEPLOY_VPS.md`. El flujo recomendado es:

1. Configurar `.env` y los dominios.
2. Levantar PostgreSQL con Docker Compose.
3. Ejecutar `npm ci`.
4. Ejecutar `npx prisma generate` y `npx prisma db push` durante este primer lanzamiento.
5. Ejecutar `npm run build`.
6. Ejecutar `dist/main.js` con PM2.
7. Publicar mediante Nginx y HTTPS.
8. Comprobar `/api/health`, login, uploads y Socket.IO.

## Tareas programadas

El backend no tiene un tick permanente por segundo. Las tareas actuales son:

- Salidas automáticas de asistencia cada 10 minutos.
- Eliminación de mensajes antiguos del chat a las 2:00 a. m.

## Pruebas y calidad

Antes de publicar:

```bash
npm run build
npm test
npm run test:e2e
```

El build de producción debe ser obligatorio antes de reiniciar el proceso en el VPS.
