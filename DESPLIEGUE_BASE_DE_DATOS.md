# Actualización de la base de datos — Reforma de horarios

Esta guía es para quien despliega en **producción**. Cubre solo el cambio de base de datos y el orden para subir backend y frontend.

## Qué cambia en la base de datos

| Cambio | Detalle |
|---|---|
| Tabla `horario_dias` | 3 columnas nuevas: `vigente_desde` (fecha, por defecto `2000-01-01`), `vigente_hasta` (fecha, vacía = sin fin) y `creado_por` (id del usuario que editó). |
| Índice único | `unique_horario_dia (id_horario, dia_semana)` se reemplaza por `unique_horario_dia_vigencia (id_horario, dia_semana, vigente_desde)`. Permite guardar varias versiones del mismo día. |
| Tabla `empleado_horario` | Se sincroniza con el horario del perfil (`usuario_detalle.id_horario`): se alinea el período abierto que difiera y se crea uno (desde hoy) para quien tenga horario y no tenga período abierto. |

**No se borra ni se modifica ningún dato de asistencia** (`horario_registro`, `reporte_diario_empleado`, justificaciones, etc.). Las filas actuales de `horario_dias` quedan igual, con `vigente_desde = 2000-01-01` y sin fecha de fin.

Archivos con el cambio (ya están en el repositorio):

- `prisma/migrations/20261004000000_reforma_horarios/migration.sql` (**una sola migración** con todo el cambio)
- `prisma/schema.prisma` (modelo actualizado)

La migración es **idempotente**: si se ejecuta dos veces no falla ni duplica datos. Se validó aplicándola sobre una base vacía y comparando el resultado con `schema.prisma` (sin diferencias).

## Orden de despliegue

1. **Respaldo** de la base de datos.
2. **Base de datos** (esta guía).
3. **Backend**: instalar, compilar y reiniciar.
4. **Frontend**: compilar y reiniciar.

La base va primero porque el backend nuevo necesita las columnas nuevas. Un backend viejo con la base nueva sigue funcionando.

## 1. Respaldo (obligatorio)

```bash
pg_dump "$DATABASE_URL" -Fc -f respaldo_antes_horarios_$(date +%Y%m%d_%H%M).dump
```

Guardar el archivo fuera del servidor. Es el punto de retorno si algo sale mal.

## 2. Aplicar el cambio en la base de datos

Desde la carpeta `MajoBackend`, con `DATABASE_URL` apuntando a producción:

```bash
# 1. Ver qué migraciones faltan (debe aparecer solo la nueva)
npx prisma migrate status

# 2. Aplicarlas
npx prisma migrate deploy

# 3. Regenerar el cliente de Prisma
npx prisma generate
```

**Importante antes del paso 2:** `migrate status` debe mostrar como pendiente **solo** `20261004000000_reforma_horarios`.

- Si dice que **también** faltan `20261002133015_init_esquema_base` o `20261003000000_agregar_tabla_planta`, significa que la base de producción se creó sin Prisma Migrate (por ejemplo con `db push`). **No** las apliques: márcalas como ya aplicadas y continúa:

  ```bash
  npx prisma migrate resolve --applied 20261002133015_init_esquema_base
  npx prisma migrate resolve --applied 20261003000000_agregar_tabla_planta
  ```

- Nota conocida: en una base **vacía**, la migración `20261003000000_agregar_tabla_planta` falla porque la inicial ya crea la tabla `planta`. No afecta a producción (ya está aplicada), solo a quien monte una base nueva desde cero.

## 3. Verificar que quedó bien

```sql
-- Debe devolver las 3 columnas: creado_por, vigente_desde, vigente_hasta
SELECT column_name FROM information_schema.columns
WHERE table_name = 'horario_dias'
  AND column_name IN ('vigente_desde', 'vigente_hasta', 'creado_por')
ORDER BY 1;

-- Debe incluir unique_horario_dia_vigencia y NO unique_horario_dia
SELECT indexname FROM pg_indexes WHERE tablename = 'horario_dias' ORDER BY 1;

-- Debe devolver 0: ningún empleado con horario en el perfil sin período abierto igual
SELECT count(*) FROM usuario_detalle ud
WHERE ud.id_horario IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM empleado_horario eh
    WHERE eh.id_empleado = ud.id_empleado
      AND eh.fecha_fin IS NULL
      AND eh.id_horario = ud.id_horario
  );
```

Opcional, **antes** de aplicar, para saber cuántos períodos de asignación se van a crear o alinear:

```sql
-- Períodos abiertos que se alinearán con el perfil
SELECT count(*) FROM empleado_horario eh
JOIN usuario_detalle ud ON ud.id_empleado = eh.id_empleado
WHERE eh.fecha_fin IS NULL AND ud.id_horario IS NOT NULL AND eh.id_horario <> ud.id_horario;

-- Períodos nuevos que se crearán
SELECT count(*) FROM usuario_detalle ud
WHERE ud.id_horario IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM empleado_horario eh
                  WHERE eh.id_empleado = ud.id_empleado AND eh.fecha_fin IS NULL);
```

## 4. Backend y frontend

```bash
# Backend (carpeta MajoBackend)
npm install
npx prisma generate
npm run build
# reiniciar el proceso (por ejemplo: pm2 restart majo-backend)

# Frontend (carpeta MajoFrontend)
npm install
npm run build
# reiniciar el proceso (por ejemplo: pm2 restart ...)
```

## 5. Prueba rápida después de desplegar (5 minutos)

1. **Estadísticas:** abrir un empleado y un mes: los días deben mostrar Puntual / Tardanza / Falta. Entrada a la hora exacta (07:00) = puntual; un minuto después (07:01) = tardanza.
2. **Horarios → Editar un horario:** debe aparecer el campo "Los cambios rigen desde" y, al final, "Historial de cambios".
3. **Horarios → Asignar horario:** debe abrir la lista de empleados con su horario y filtros.
4. **Estadísticas → Editar horas masivo → Elegir días y horario:** debe abrir el calendario para marcar días.

## Si algo sale mal (reversa)

La forma segura es **restaurar el respaldo** del paso 1:

```bash
pg_restore --clean --if-exists -d "$DATABASE_URL" respaldo_antes_horarios_AAAAMMDD_HHMM.dump
```

y volver a la versión anterior del backend y frontend. No se recomienda deshacer los cambios a mano: una vez que se editen horarios con la versión nueva, `horario_dias` puede tener varias versiones por día, y el índice único antiguo no se podría volver a crear.

## Qué cambia para el usuario (resumen)

- Editar un horario ya no altera el pasado: los días anteriores se siguen evaluando con el horario que tenían.
- Estadísticas es la única fuente de los estados de asistencia; calendarios, reportes, panel y equipos coinciden con ella.
- Tolerancia de tardanza fija en 0 minutos.
- La edición masiva de horas solo permite días del horario actual del empleado.
