-- CreateTable
CREATE TABLE "anuncio" (
    "id" BIGSERIAL NOT NULL,
    "titulo" VARCHAR(200) NOT NULL,
    "subtitulo" VARCHAR(200),
    "descripcion" TEXT,
    "imagen_nombre" VARCHAR(255),
    "imagen_ruta" VARCHAR(500),
    "fecha_publicacion" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "fecha_vencimiento" TIMESTAMP(6),
    "activo" BOOLEAN DEFAULT true,
    "requisitos" VARCHAR(500),
    "id_tipo_noticia" BIGINT,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "anuncio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "banco" (
    "id" BIGSERIAL NOT NULL,
    "nombre" VARCHAR(100) NOT NULL,
    "codigo" VARCHAR(20),
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "banco_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bano" (
    "id" BIGSERIAL NOT NULL,
    "nombre" VARCHAR(100) NOT NULL,
    "piso" VARCHAR(50) NOT NULL,
    "estado" VARCHAR(20) DEFAULT 'disponible',
    "url_imagen" VARCHAR(255),
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bano_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bano_diario" (
    "id" BIGSERIAL NOT NULL,
    "id_empleado" BIGINT NOT NULL,
    "fecha" DATE NOT NULL,
    "tiempo_total" INTEGER DEFAULT 0,
    "exceso" INTEGER DEFAULT 0,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bano_diario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bano_turno" (
    "id" BIGSERIAL NOT NULL,
    "id_empleado" BIGINT NOT NULL,
    "id_bano" BIGINT,
    "fecha" DATE NOT NULL,
    "hora_inicio" TIMESTAMP(6) NOT NULL,
    "hora_fin" TIMESTAMP(6),
    "duracion" INTEGER DEFAULT 0,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bano_turno_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campana" (
    "id" BIGSERIAL NOT NULL,
    "nombre" VARCHAR(200) NOT NULL,
    "descripcion" TEXT,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "campana_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "carrera" (
    "id" BIGSERIAL NOT NULL,
    "nombre" VARCHAR(200) NOT NULL,
    "id_instituto" BIGINT,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "carrera_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "comision_historial" (
    "id" BIGSERIAL NOT NULL,
    "id_venta" BIGINT NOT NULL,
    "id_empleado" BIGINT,
    "estado_anterior" VARCHAR(20),
    "estado_nuevo" VARCHAR(20) NOT NULL,
    "comentario" TEXT,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "comision_historial_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "comision_venta" (
    "id" BIGSERIAL NOT NULL,
    "id_asesor" BIGINT NOT NULL,
    "id_campana" BIGINT,
    "dni_cliente" VARCHAR(20),
    "nombre_cliente" VARCHAR(200) NOT NULL,
    "monto" DECIMAL(12,2) DEFAULT 0,
    "estado" VARCHAR(20) DEFAULT 'activa',
    "fecha_venta" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "comision_venta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "configuracion" (
    "id" BIGSERIAL NOT NULL,
    "clave" VARCHAR(100) NOT NULL,
    "valor" VARCHAR(255) NOT NULL,
    "descripcion" TEXT,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "configuracion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "distrito" (
    "id" BIGSERIAL NOT NULL,
    "nombre" VARCHAR(100) NOT NULL,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "distrito_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "doc_identidad" (
    "id" BIGSERIAL NOT NULL,
    "nombre" VARCHAR(50) NOT NULL,
    "cantidad_caracteres" INTEGER,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "doc_identidad_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documentos" (
    "id" BIGSERIAL NOT NULL,
    "id_empleado" BIGINT NOT NULL,
    "nombre_archivo" VARCHAR(255) NOT NULL,
    "categoria" VARCHAR(100) NOT NULL,
    "ruta_archivo" VARCHAR(500) NOT NULL,
    "peso_bytes" BIGINT DEFAULT 0,
    "fecha_subida" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "documentos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "empleado_horario" (
    "id" BIGSERIAL NOT NULL,
    "id_empleado" BIGINT NOT NULL,
    "id_horario" BIGINT NOT NULL,
    "fecha_inicio" DATE NOT NULL,
    "fecha_fin" DATE,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "empleado_horario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "equipo" (
    "id" BIGSERIAL NOT NULL,
    "nombre" VARCHAR(100) NOT NULL,
    "id_campana" BIGINT,
    "objetivo" TEXT,
    "estado" VARCHAR(20) DEFAULT 'Activo',
    "equipo_padre_id" BIGINT,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6),
    "supervisor_id" BIGINT,

    CONSTRAINT "equipo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "equipo_miembro" (
    "id_equipo" BIGINT NOT NULL,
    "id_empleado" BIGINT NOT NULL,
    "rol_en_equipo" VARCHAR(50) DEFAULT 'miembro',
    "fecha_asignado" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pk_equipo_miembro" PRIMARY KEY ("id_equipo","id_empleado")
);

-- CreateTable
CREATE TABLE "feriado" (
    "id" BIGSERIAL NOT NULL,
    "fecha" DATE NOT NULL,
    "nombre" VARCHAR(200) NOT NULL,
    "descripcion" TEXT,
    "tipo" VARCHAR(20) DEFAULT 'feriado',
    "aplica_todos" BOOLEAN DEFAULT true,
    "id_empleado" BIGINT,
    "es_laborable" BOOLEAN DEFAULT false,
    "es_medio_dia" BOOLEAN DEFAULT false,
    "hora_limite" TIME(6),
    "pago_extra" BOOLEAN DEFAULT false,
    "requiere_autorizacion" BOOLEAN DEFAULT false,
    "horas_extras_aplica" BOOLEAN DEFAULT false,
    "horas_extras_tipo" VARCHAR(20) DEFAULT 'simple',
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "fecha_fin" DATE,

    CONSTRAINT "feriado_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grupo_fusionado" (
    "id" BIGSERIAL NOT NULL,
    "nombre" VARCHAR(100) NOT NULL,
    "fecha_fusion" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "grupo_fusionado_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grupo_fusionado_equipo" (
    "id_grupo" BIGINT NOT NULL,
    "id_equipo" BIGINT NOT NULL,
    "supervisor_id" BIGINT,
    "empleado_ids" JSONB DEFAULT '[]',

    CONSTRAINT "grupo_fusionado_equipo_pkey" PRIMARY KEY ("id_grupo","id_equipo")
);

-- CreateTable
CREATE TABLE "hijo_documento" (
    "id_hijo" BIGINT NOT NULL,
    "id_doc_identidad" BIGINT NOT NULL,
    "numero_documento" VARCHAR(20) NOT NULL,
    "archivo_ruta" VARCHAR(500),
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hijo_documento_pkey" PRIMARY KEY ("id_hijo")
);

-- CreateTable
CREATE TABLE "horario" (
    "id" BIGSERIAL NOT NULL,
    "nombre" VARCHAR(100) NOT NULL,
    "hora_entrada" TIME(6) NOT NULL,
    "hora_salida" TIME(6) NOT NULL,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "estado" VARCHAR(20) NOT NULL DEFAULT 'activo',

    CONSTRAINT "horario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "horario_dias" (
    "id" BIGSERIAL NOT NULL,
    "id_horario" BIGINT NOT NULL,
    "dia_semana" INTEGER NOT NULL,
    "es_laborable" BOOLEAN DEFAULT true,
    "hora_entrada" TIME(6),
    "hora_salida" TIME(6),
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "horario_dias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "horario_registro" (
    "id" BIGSERIAL NOT NULL,
    "id_empleado" BIGINT NOT NULL,
    "entrada" TIMESTAMP(6) NOT NULL,
    "inicio_break" TIMESTAMP(6),
    "fin_break" TIMESTAMP(6),
    "inicio_almuerzo" TIMESTAMP(6),
    "fin_almuerzo" TIMESTAMP(6),
    "salida" TIMESTAMP(6),
    "salida_automatica" BOOLEAN DEFAULT false,
    "estado" VARCHAR(20) DEFAULT 'puntual',
    "observacion" TEXT,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "fecha" DATE,
    "id_horario" BIGINT,
    "acepto_extras" BOOLEAN NOT NULL DEFAULT false,
    "inicio_extras" TIMESTAMP(6),

    CONSTRAINT "horario_registro_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "instituto" (
    "id" BIGSERIAL NOT NULL,
    "nombre" VARCHAR(200) NOT NULL,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "instituto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "justificacion" (
    "id" BIGSERIAL NOT NULL,
    "id_supervisor" BIGINT NOT NULL,
    "id_empleado" BIGINT NOT NULL,
    "tipo_justificacion" VARCHAR(50) NOT NULL,
    "fecha_inicio" DATE NOT NULL,
    "fecha_fin" DATE NOT NULL,
    "motivo" TEXT NOT NULL,
    "archivo_nombre" VARCHAR(255),
    "archivo_ruta" VARCHAR(500),
    "comentario_admin" TEXT,
    "comentario_supervisor" TEXT,
    "estado" VARCHAR(20) DEFAULT 'pendiente',
    "fecha_respuesta" TIMESTAMP(6),
    "id_respondio" BIGINT,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "justificacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "justificacion_dia" (
    "id" BIGSERIAL NOT NULL,
    "id_justificacion" BIGINT NOT NULL,
    "fecha" DATE NOT NULL,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "justificacion_dia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meta" (
    "id" BIGSERIAL NOT NULL,
    "id_campana" BIGINT,
    "id_rol" BIGINT,
    "id_empleado" BIGINT,
    "tipo" VARCHAR(50) NOT NULL,
    "valor_meta" DECIMAL(12,2) NOT NULL,
    "valor_actual" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "fecha_inicio" DATE NOT NULL,
    "fecha_fin" DATE NOT NULL,
    "activo" BOOLEAN DEFAULT true,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "meta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meta_historial" (
    "id" BIGSERIAL NOT NULL,
    "id_meta" BIGINT NOT NULL,
    "id_empleado" BIGINT,
    "id_campana" BIGINT,
    "id_rol" BIGINT,
    "tipo" VARCHAR(50),
    "valor_meta" DECIMAL(12,2),
    "fecha_inicio" DATE,
    "fecha_fin" DATE,
    "accion" VARCHAR(20) NOT NULL,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "meta_historial_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nacionalidad" (
    "id" BIGSERIAL NOT NULL,
    "nombre" VARCHAR(100) NOT NULL,
    "codigo_iso" CHAR(3),
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "nacionalidad_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recibos_honorarios" (
    "id" BIGSERIAL NOT NULL,
    "id_empleado" BIGINT NOT NULL,
    "mes" INTEGER NOT NULL,
    "anio" INTEGER NOT NULL,
    "ruta_archivo" VARCHAR(500),
    "ruta_foto" VARCHAR(500),
    "nombre_original" VARCHAR(255),
    "estado" VARCHAR(20) DEFAULT 'subido',
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recibos_honorarios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reporte_diario_empleado" (
    "id" BIGSERIAL NOT NULL,
    "id_empleado" BIGINT NOT NULL,
    "fecha" DATE NOT NULL,
    "horas_laborales_minutos" INTEGER DEFAULT 0,
    "tardanza_minutos" INTEGER DEFAULT 0,
    "horas_extras_minutos" INTEGER DEFAULT 0,
    "horas_faltantes_minutos" INTEGER DEFAULT 0,
    "exceso_break" INTEGER DEFAULT 0,
    "exceso_almuerzo" INTEGER DEFAULT 0,
    "exceso_bano" INTEGER DEFAULT 0,
    "es_feriado" BOOLEAN DEFAULT false,
    "es_no_laborable" BOOLEAN DEFAULT false,
    "justificado" BOOLEAN DEFAULT false,
    "observacion" TEXT,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "break_usado" BOOLEAN NOT NULL DEFAULT false,
    "almuerzo_usado" BOOLEAN NOT NULL DEFAULT false,
    "bano_usado" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "reporte_diario_empleado_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rol" (
    "id" BIGSERIAL NOT NULL,
    "nombre" VARCHAR(100) NOT NULL,
    "descripcion" TEXT,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "rol_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tarea" (
    "id" BIGSERIAL NOT NULL,
    "titulo" VARCHAR(200) NOT NULL,
    "descripcion" TEXT,
    "id_creador" BIGINT NOT NULL,
    "id_empleado" BIGINT NOT NULL,
    "id_categoria" BIGINT,
    "prioridad" VARCHAR(20) DEFAULT 'media',
    "fecha_vencimiento" DATE,
    "entregable_esperado" TEXT,
    "progreso" INTEGER DEFAULT 0,
    "estado" VARCHAR(20) DEFAULT 'pendiente',
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tarea_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tarea_categoria" (
    "id" BIGSERIAL NOT NULL,
    "nombre" VARCHAR(100) NOT NULL,
    "descripcion" TEXT,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "tarea_categoria_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tarea_comentario" (
    "id" BIGSERIAL NOT NULL,
    "id_tarea" BIGINT NOT NULL,
    "id_empleado" BIGINT NOT NULL,
    "comentario" TEXT NOT NULL,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tarea_comentario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tarea_evidencia" (
    "id" BIGSERIAL NOT NULL,
    "id_tarea" BIGINT NOT NULL,
    "nombre" VARCHAR(255) NOT NULL,
    "tipo" VARCHAR(50) NOT NULL,
    "peso" BIGINT DEFAULT 0,
    "ruta" VARCHAR(500) NOT NULL,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tarea_evidencia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tarea_historial" (
    "id" BIGSERIAL NOT NULL,
    "id_tarea" BIGINT NOT NULL,
    "id_empleado" BIGINT NOT NULL,
    "accion" VARCHAR(50) NOT NULL,
    "comentario" TEXT,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tarea_historial_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tipo_empleado" (
    "id" BIGSERIAL NOT NULL,
    "nombre" VARCHAR(100) NOT NULL,
    "descripcion" TEXT,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "tipo_empleado_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tipo_noticia" (
    "id" BIGSERIAL NOT NULL,
    "nombre" VARCHAR(100) NOT NULL,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "tipo_noticia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usuario" (
    "id" BIGSERIAL NOT NULL,
    "usuario" VARCHAR(100) NOT NULL,
    "correo_empresarial" VARCHAR(255),
    "password" VARCHAR(255) NOT NULL,
    "estado" VARCHAR(20) DEFAULT 'activo',
    "ultimo_login" TIMESTAMP(6),
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "codigo_usado" VARCHAR(20),
    "fecha_respuesta" TIMESTAMP(6),
    "id_respondio" BIGINT,
    "motivo_rechazo" TEXT,
    "origen" VARCHAR(20) DEFAULT 'admin',
    "creado_por" VARCHAR(120),
    "es_admin_chat" BOOLEAN NOT NULL DEFAULT false,
    "permiso_chat_admin" BOOLEAN NOT NULL DEFAULT false,
    "fecha_revocacion" TIMESTAMP(6),

    CONSTRAINT "usuario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usuario_banco" (
    "id_empleado" BIGINT NOT NULL,
    "id_banco" BIGINT NOT NULL,
    "numero_cuenta" VARCHAR(30),
    "cci" VARCHAR(30),
    "tipo_moneda" VARCHAR(3) NOT NULL DEFAULT 'PEN',
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "usuario_banco_pkey" PRIMARY KEY ("id_empleado")
);

-- CreateTable
CREATE TABLE "usuario_contacto" (
    "id_empleado" BIGINT NOT NULL,
    "correo_personal" VARCHAR(255),
    "telefono" VARCHAR(20),
    "whatsapp" VARCHAR(20),
    "telefono_emergencia" VARCHAR(20),
    "contacto_emergencia" VARCHAR(150),
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "usuario_contacto_pkey" PRIMARY KEY ("id_empleado")
);

-- CreateTable
CREATE TABLE "usuario_detalle" (
    "id_empleado" BIGINT NOT NULL,
    "nombres" VARCHAR(100) NOT NULL,
    "apellidos" VARCHAR(100) NOT NULL,
    "fecha_nacimiento" DATE,
    "direccion" TEXT,
    "id_nacionalidad" BIGINT,
    "id_rol" BIGINT NOT NULL,
    "id_campana" BIGINT,
    "id_tipo_empleado" BIGINT,
    "id_horario" BIGINT,
    "url_foto_perfil" VARCHAR(500),
    "fecha_ingreso" DATE NOT NULL DEFAULT CURRENT_DATE,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "id_distrito" BIGINT,

    CONSTRAINT "usuario_detalle_pkey" PRIMARY KEY ("id_empleado")
);

-- CreateTable
CREATE TABLE "usuario_hijo" (
    "id" BIGSERIAL NOT NULL,
    "id_empleado" BIGINT NOT NULL,
    "nombres" VARCHAR(100) NOT NULL,
    "apellidos" VARCHAR(100) NOT NULL,
    "fecha_nacimiento" DATE NOT NULL,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "tipo_documento" VARCHAR(20),
    "numero_documento" VARCHAR(30),
    "url_documento" VARCHAR(500),

    CONSTRAINT "usuario_hijo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usuario_identidad" (
    "id_empleado" BIGINT NOT NULL,
    "id_doc_identidad" BIGINT NOT NULL,
    "numero_documento" VARCHAR(20) NOT NULL,
    "fecha_emision" DATE,
    "fecha_vencimiento" DATE,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "usuario_identidad_pkey" PRIMARY KEY ("id_empleado")
);

-- CreateTable
CREATE TABLE "usuario_practicante" (
    "id_empleado" BIGINT NOT NULL,
    "institucion" VARCHAR(200) NOT NULL,
    "carrera" VARCHAR(200) NOT NULL,
    "fecha_inicio" DATE NOT NULL,
    "fecha_fin" DATE NOT NULL,
    "historial" JSONB DEFAULT '{}',
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "id_instituto" BIGINT,
    "id_carrera" BIGINT,
    "id_ciclo" BIGINT,

    CONSTRAINT "usuario_practicante_pkey" PRIMARY KEY ("id_empleado")
);

-- CreateTable
CREATE TABLE "practicante_asistencia_diaria" (
    "id" BIGSERIAL NOT NULL,
    "id_empleado" BIGINT NOT NULL,
    "fecha" DATE NOT NULL,
    "hora_entrada" TIMESTAMP(6),
    "hora_salida" TIMESTAMP(6),
    "inicio_break" TIMESTAMP(6),
    "fin_break" TIMESTAMP(6),
    "inicio_almuerzo" TIMESTAMP(6),
    "fin_almuerzo" TIMESTAMP(6),
    "tiempo_bano_seg" INTEGER NOT NULL DEFAULT 0,
    "ultimo_bano_ini" TIMESTAMP(6),
    "ultimo_bano_fin" TIMESTAMP(6),
    "ultimo_pausa_ini" TIMESTAMP(6),
    "ultimo_pausa_fin" TIMESTAMP(6),
    "tiempo_pausado_seg" INTEGER NOT NULL DEFAULT 0,
    "minutos_trabajados" INTEGER NOT NULL DEFAULT 0,
    "estado" VARCHAR(20) DEFAULT 'activo',
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "practicante_asistencia_diaria_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "factura_pago" (
    "id" BIGSERIAL NOT NULL,
    "id_empleado" BIGINT NOT NULL,
    "mes_facturacion" VARCHAR(20) NOT NULL,
    "periodo" VARCHAR(30) NOT NULL,
    "estado" VARCHAR(20) NOT NULL DEFAULT 'Pendiente',
    "archivo_nombre" VARCHAR(255),
    "archivo_ruta" VARCHAR(500),
    "tipo_archivo" VARCHAR(50),
    "peso_bytes" BIGINT DEFAULT 0,
    "fecha_subida" TIMESTAMP(6),
    "subido_por" VARCHAR(100) DEFAULT 'Admin',
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "factura_pago_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ciclo" (
    "id" BIGSERIAL NOT NULL,
    "nombre" VARCHAR(50) NOT NULL,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "ciclo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_conversacion" (
    "id" BIGSERIAL NOT NULL,
    "tipo" VARCHAR(20) NOT NULL DEFAULT 'directo',
    "nombre" VARCHAR(200),
    "url_avatar" VARCHAR(500),
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_conversacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_participante" (
    "id" BIGSERIAL NOT NULL,
    "id_conversacion" BIGINT NOT NULL,
    "id_empleado" BIGINT NOT NULL,
    "rol" VARCHAR(20) NOT NULL DEFAULT 'miembro',
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "fijado" BOOLEAN NOT NULL DEFAULT false,
    "notificaciones_activas" BOOLEAN NOT NULL DEFAULT true,
    "eliminado_para_mi" BOOLEAN NOT NULL DEFAULT false,
    "fecha_eliminacion" TIMESTAMP(6),
    "unido_en" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ultimo_mensaje_leido_id" BIGINT,

    CONSTRAINT "chat_participante_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_mensaje" (
    "id" BIGSERIAL NOT NULL,
    "id_conversacion" BIGINT NOT NULL,
    "id_remitente" BIGINT NOT NULL,
    "texto" TEXT,
    "editado" BOOLEAN NOT NULL DEFAULT false,
    "editado_en" TIMESTAMP(6),
    "anulado" BOOLEAN NOT NULL DEFAULT false,
    "fijado_en" TIMESTAMP(6),
    "id_respuesta_a" BIGINT,
    "creado_en" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "respuesta_original_eliminada" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "chat_mensaje_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_adjunto" (
    "id" BIGSERIAL NOT NULL,
    "id_mensaje" BIGINT NOT NULL,
    "nombre" VARCHAR(255) NOT NULL,
    "tipo" VARCHAR(255) NOT NULL,
    "url" VARCHAR(500) NOT NULL,
    "size" VARCHAR(50),
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_adjunto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_reaccion" (
    "id" BIGSERIAL NOT NULL,
    "id_mensaje" BIGINT NOT NULL,
    "id_empleado" BIGINT NOT NULL,
    "emoji" VARCHAR(10) NOT NULL,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_reaccion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "noticia" (
    "id" BIGSERIAL NOT NULL,
    "titulo" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL,
    "imageUrl" TEXT,
    "importancia" TEXT NOT NULL,
    "posicion" INTEGER NOT NULL DEFAULT 1,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "fechaVencimiento" TIMESTAMP(6),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "noticia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chiste" (
    "id" BIGSERIAL NOT NULL,
    "text" TEXT NOT NULL,
    "id_empleado" BIGINT NOT NULL,
    "rolAutor" TEXT NOT NULL,
    "estado" TEXT NOT NULL,
    "motivoRevision" TEXT,
    "likes" INTEGER NOT NULL DEFAULT 0,
    "dislikes" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chiste_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notificacion" (
    "id" BIGSERIAL NOT NULL,
    "id_empleado" BIGINT NOT NULL,
    "titulo" VARCHAR(255) NOT NULL,
    "descripcion" TEXT,
    "href" VARCHAR(500),
    "leida" BOOLEAN NOT NULL DEFAULT false,
    "creado_en" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notificacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "planta" (
    "id" BIGSERIAL NOT NULL,
    "nombre" VARCHAR(50) NOT NULL,
    "creado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "planta_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_anuncio_activo" ON "anuncio"("activo");

-- CreateIndex
CREATE INDEX "idx_anuncio_tipo" ON "anuncio"("id_tipo_noticia");

-- CreateIndex
CREATE UNIQUE INDEX "banco_nombre_key" ON "banco"("nombre");

-- CreateIndex
CREATE UNIQUE INDEX "bano_nombre_key" ON "bano"("nombre");

-- CreateIndex
CREATE INDEX "idx_bano_diario_empleado_fecha" ON "bano_diario"("id_empleado", "fecha");

-- CreateIndex
CREATE UNIQUE INDEX "unique_empleado_fecha_bano" ON "bano_diario"("id_empleado", "fecha");

-- CreateIndex
CREATE INDEX "idx_bano_turno_activo" ON "bano_turno"("id_empleado") WHERE (hora_fin IS NULL);

-- CreateIndex
CREATE INDEX "idx_bano_turno_empleado_fecha" ON "bano_turno"("id_empleado", "fecha");

-- CreateIndex
CREATE UNIQUE INDEX "unique_empleado_hora_inicio_bano" ON "bano_turno"("id_empleado", "hora_inicio");

-- CreateIndex
CREATE UNIQUE INDEX "campana_nombre_key" ON "campana"("nombre");

-- CreateIndex
CREATE UNIQUE INDEX "carrera_nombre_key" ON "carrera"("nombre");

-- CreateIndex
CREATE INDEX "idx_comision_venta_asesor" ON "comision_venta"("id_asesor");

-- CreateIndex
CREATE INDEX "idx_comision_venta_campana" ON "comision_venta"("id_campana");

-- CreateIndex
CREATE INDEX "idx_comision_venta_estado" ON "comision_venta"("estado");

-- CreateIndex
CREATE INDEX "idx_comision_venta_fecha" ON "comision_venta"("fecha_venta" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "configuracion_clave_key" ON "configuracion"("clave");

-- CreateIndex
CREATE UNIQUE INDEX "distrito_nombre_key" ON "distrito"("nombre");

-- CreateIndex
CREATE UNIQUE INDEX "doc_identidad_nombre_key" ON "doc_identidad"("nombre");

-- CreateIndex
CREATE INDEX "idx_doc_categoria" ON "documentos"("categoria");

-- CreateIndex
CREATE INDEX "idx_doc_empleado" ON "documentos"("id_empleado");

-- CreateIndex
CREATE INDEX "idx_empleado_horario_empleado_fecha" ON "empleado_horario"("id_empleado", "fecha_inicio", "fecha_fin");

-- CreateIndex
CREATE INDEX "idx_empleado_horario_vigente" ON "empleado_horario"("id_empleado") WHERE (fecha_fin IS NULL);

-- CreateIndex
CREATE INDEX "idx_equipo_supervisor" ON "equipo"("supervisor_id");

-- CreateIndex
CREATE INDEX "idx_equipo_miembro_empleado" ON "equipo_miembro"("id_empleado");

-- CreateIndex
CREATE INDEX "idx_equipo_miembro_equipo" ON "equipo_miembro"("id_equipo");

-- CreateIndex
CREATE INDEX "idx_feriado_fecha" ON "feriado"("fecha");

-- CreateIndex
CREATE INDEX "idx_feriado_periodo" ON "feriado"("fecha", "fecha_fin");

-- CreateIndex
CREATE INDEX "idx_gfe_equipo" ON "grupo_fusionado_equipo"("id_equipo");

-- CreateIndex
CREATE INDEX "idx_gfe_grupo" ON "grupo_fusionado_equipo"("id_grupo");

-- CreateIndex
CREATE UNIQUE INDEX "horario_nombre_key" ON "horario"("nombre");

-- CreateIndex
CREATE INDEX "idx_horario_estado" ON "horario"("estado");

-- CreateIndex
CREATE INDEX "idx_horario_dias_horario_dia" ON "horario_dias"("id_horario", "dia_semana");

-- CreateIndex
CREATE UNIQUE INDEX "unique_horario_dia" ON "horario_dias"("id_horario", "dia_semana");

-- CreateIndex
CREATE INDEX "idx_horario_registro_empleado_dia" ON "horario_registro"("id_empleado", "fecha");

-- CreateIndex
CREATE INDEX "idx_horario_registro_empleado_fecha" ON "horario_registro"("id_empleado", "entrada");

-- CreateIndex
CREATE INDEX "idx_horario_registro_estado" ON "horario_registro"("estado");

-- CreateIndex
CREATE INDEX "idx_horario_registro_fecha" ON "horario_registro"("entrada");

-- CreateIndex
CREATE INDEX "idx_horario_registro_horario" ON "horario_registro"("id_horario");

-- CreateIndex
CREATE INDEX "idx_horario_registro_sin_salida" ON "horario_registro"("id_empleado", "entrada") WHERE (salida IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "unique_empleado_entrada" ON "horario_registro"("id_empleado", "entrada");

-- CreateIndex
CREATE UNIQUE INDEX "instituto_nombre_key" ON "instituto"("nombre");

-- CreateIndex
CREATE INDEX "idx_justificacion_empleado" ON "justificacion"("id_empleado");

-- CreateIndex
CREATE INDEX "idx_justificacion_estado" ON "justificacion"("estado");

-- CreateIndex
CREATE INDEX "idx_justificacion_fechas" ON "justificacion"("fecha_inicio", "fecha_fin");

-- CreateIndex
CREATE INDEX "idx_justificacion_supervisor" ON "justificacion"("id_supervisor");

-- CreateIndex
CREATE INDEX "idx_justificacion_dia_fecha" ON "justificacion_dia"("fecha");

-- CreateIndex
CREATE INDEX "idx_justificacion_dia_justificacion" ON "justificacion_dia"("id_justificacion");

-- CreateIndex
CREATE UNIQUE INDEX "unique_justificacion_dia" ON "justificacion_dia"("id_justificacion", "fecha");

-- CreateIndex
CREATE INDEX "idx_meta_activas" ON "meta"("fecha_inicio", "fecha_fin") WHERE (activo = true);

-- CreateIndex
CREATE INDEX "idx_meta_campana" ON "meta"("id_campana") WHERE (activo = true);

-- CreateIndex
CREATE INDEX "idx_meta_empleado" ON "meta"("id_empleado") WHERE (activo = true);

-- CreateIndex
CREATE INDEX "idx_meta_rol" ON "meta"("id_rol") WHERE (activo = true);

-- CreateIndex
CREATE UNIQUE INDEX "nacionalidad_nombre_key" ON "nacionalidad"("nombre");

-- CreateIndex
CREATE INDEX "idx_recibo_empleado" ON "recibos_honorarios"("id_empleado");

-- CreateIndex
CREATE INDEX "idx_recibo_mes_anio" ON "recibos_honorarios"("mes", "anio");

-- CreateIndex
CREATE UNIQUE INDEX "unique_recibo_empleado_mes" ON "recibos_honorarios"("id_empleado", "mes", "anio");

-- CreateIndex
CREATE INDEX "idx_reporte_empleado" ON "reporte_diario_empleado"("id_empleado");

-- CreateIndex
CREATE INDEX "idx_reporte_empleado_fecha" ON "reporte_diario_empleado"("id_empleado", "fecha");

-- CreateIndex
CREATE INDEX "idx_reporte_fecha" ON "reporte_diario_empleado"("fecha");

-- CreateIndex
CREATE UNIQUE INDEX "unique_reporte_empleado_fecha" ON "reporte_diario_empleado"("id_empleado", "fecha");

-- CreateIndex
CREATE UNIQUE INDEX "rol_nombre_key" ON "rol"("nombre");

-- CreateIndex
CREATE INDEX "idx_tarea_creador" ON "tarea"("id_creador");

-- CreateIndex
CREATE INDEX "idx_tarea_empleado" ON "tarea"("id_empleado");

-- CreateIndex
CREATE INDEX "idx_tarea_estado" ON "tarea"("estado");

-- CreateIndex
CREATE INDEX "idx_tarea_vencimiento" ON "tarea"("fecha_vencimiento") WHERE ((estado)::text <> ALL (ARRAY[('completada'::character varying)::text, ('cancelada'::character varying)::text]));

-- CreateIndex
CREATE UNIQUE INDEX "tarea_categoria_nombre_key" ON "tarea_categoria"("nombre");

-- CreateIndex
CREATE UNIQUE INDEX "tipo_empleado_nombre_key" ON "tipo_empleado"("nombre");

-- CreateIndex
CREATE UNIQUE INDEX "tipo_noticia_nombre_key" ON "tipo_noticia"("nombre");

-- CreateIndex
CREATE UNIQUE INDEX "usuario_usuario_key" ON "usuario"("usuario");

-- CreateIndex
CREATE UNIQUE INDEX "usuario_correo_empresarial_key" ON "usuario"("correo_empresarial");

-- CreateIndex
CREATE INDEX "idx_usuario_correo" ON "usuario"("correo_empresarial");

-- CreateIndex
CREATE INDEX "idx_usuario_estado" ON "usuario"("estado");

-- CreateIndex
CREATE INDEX "idx_usuario_usuario" ON "usuario"("usuario");

-- CreateIndex
CREATE INDEX "idx_usuario_es_admin_chat" ON "usuario"("es_admin_chat");

-- CreateIndex
CREATE UNIQUE INDEX "usuario_banco_cci_key" ON "usuario_banco"("cci");

-- CreateIndex
CREATE INDEX "idx_usuario_detalle_apellidos" ON "usuario_detalle"("apellidos");

-- CreateIndex
CREATE INDEX "idx_usuario_detalle_campana" ON "usuario_detalle"("id_campana");

-- CreateIndex
CREATE INDEX "idx_usuario_detalle_nombres" ON "usuario_detalle"("nombres");

-- CreateIndex
CREATE INDEX "idx_usuario_detalle_rol" ON "usuario_detalle"("id_rol");

-- CreateIndex
CREATE UNIQUE INDEX "usuario_identidad_numero_documento_key" ON "usuario_identidad"("numero_documento");

-- CreateIndex
CREATE INDEX "idx_pract_asist_empleado_fecha" ON "practicante_asistencia_diaria"("id_empleado", "fecha");

-- CreateIndex
CREATE UNIQUE INDEX "unique_pract_asist_dia" ON "practicante_asistencia_diaria"("id_empleado", "fecha");

-- CreateIndex
CREATE INDEX "idx_factura_empleado" ON "factura_pago"("id_empleado");

-- CreateIndex
CREATE INDEX "idx_factura_mes" ON "factura_pago"("mes_facturacion");

-- CreateIndex
CREATE UNIQUE INDEX "unique_factura_empleado_mes" ON "factura_pago"("id_empleado", "mes_facturacion");

-- CreateIndex
CREATE UNIQUE INDEX "ciclo_nombre_key" ON "ciclo"("nombre");

-- CreateIndex
CREATE INDEX "idx_chat_conv_tipo" ON "chat_conversacion"("tipo");

-- CreateIndex
CREATE INDEX "idx_chat_part_lista_usuario" ON "chat_participante"("id_empleado", "activo", "eliminado_para_mi");

-- CreateIndex
CREATE UNIQUE INDEX "unique_chat_participante" ON "chat_participante"("id_conversacion", "id_empleado");

-- CreateIndex
CREATE INDEX "idx_chat_msg_conv_fecha" ON "chat_mensaje"("id_conversacion", "creado_en" DESC);

-- CreateIndex
CREATE INDEX "idx_chat_msg_creado_en" ON "chat_mensaje"("creado_en");

-- CreateIndex
CREATE INDEX "idx_chat_msg_remitente" ON "chat_mensaje"("id_remitente");

-- CreateIndex
CREATE INDEX "idx_chat_adj_mensaje" ON "chat_adjunto"("id_mensaje");

-- CreateIndex
CREATE INDEX "idx_chat_reacc_mensaje" ON "chat_reaccion"("id_mensaje");

-- CreateIndex
CREATE UNIQUE INDEX "unique_chat_reaccion" ON "chat_reaccion"("id_mensaje", "id_empleado", "emoji");

-- CreateIndex
CREATE INDEX "idx_notificacion_empleado" ON "notificacion"("id_empleado");

-- CreateIndex
CREATE INDEX "idx_notificacion_leida" ON "notificacion"("leida");

-- CreateIndex
CREATE UNIQUE INDEX "planta_nombre_key" ON "planta"("nombre");

-- AddForeignKey
ALTER TABLE "anuncio" ADD CONSTRAINT "fk_anuncio_tipo" FOREIGN KEY ("id_tipo_noticia") REFERENCES "tipo_noticia"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "bano_diario" ADD CONSTRAINT "fk_bano_diario_empleado" FOREIGN KEY ("id_empleado") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "bano_turno" ADD CONSTRAINT "fk_bano_turno_bano" FOREIGN KEY ("id_bano") REFERENCES "bano"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "bano_turno" ADD CONSTRAINT "fk_bano_turno_empleado" FOREIGN KEY ("id_empleado") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "carrera" ADD CONSTRAINT "fk_carrera_instituto" FOREIGN KEY ("id_instituto") REFERENCES "instituto"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "comision_historial" ADD CONSTRAINT "fk_historial_empleado" FOREIGN KEY ("id_empleado") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "comision_historial" ADD CONSTRAINT "fk_historial_venta" FOREIGN KEY ("id_venta") REFERENCES "comision_venta"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "comision_venta" ADD CONSTRAINT "fk_venta_asesor" FOREIGN KEY ("id_asesor") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "comision_venta" ADD CONSTRAINT "fk_venta_campana" FOREIGN KEY ("id_campana") REFERENCES "campana"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "documentos" ADD CONSTRAINT "fk_doc_empleado" FOREIGN KEY ("id_empleado") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "empleado_horario" ADD CONSTRAINT "fk_empleado_horario_horario" FOREIGN KEY ("id_horario") REFERENCES "horario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "empleado_horario" ADD CONSTRAINT "fk_empleado_horario_usuario" FOREIGN KEY ("id_empleado") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "equipo" ADD CONSTRAINT "fk_equipo_campana" FOREIGN KEY ("id_campana") REFERENCES "campana"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "equipo" ADD CONSTRAINT "fk_equipo_padre" FOREIGN KEY ("equipo_padre_id") REFERENCES "equipo"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "equipo" ADD CONSTRAINT "fk_equipo_supervisor" FOREIGN KEY ("supervisor_id") REFERENCES "usuario"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "equipo_miembro" ADD CONSTRAINT "fk_equipo_miembro_empleado" FOREIGN KEY ("id_empleado") REFERENCES "usuario"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "equipo_miembro" ADD CONSTRAINT "fk_equipo_miembro_equipo" FOREIGN KEY ("id_equipo") REFERENCES "equipo"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "feriado" ADD CONSTRAINT "fk_feriado_empleado" FOREIGN KEY ("id_empleado") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "grupo_fusionado_equipo" ADD CONSTRAINT "grupo_fusionado_equipo_id_equipo_fkey" FOREIGN KEY ("id_equipo") REFERENCES "equipo"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "grupo_fusionado_equipo" ADD CONSTRAINT "grupo_fusionado_equipo_id_grupo_fkey" FOREIGN KEY ("id_grupo") REFERENCES "grupo_fusionado"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hijo_documento" ADD CONSTRAINT "fk_hijo_doc_hijo" FOREIGN KEY ("id_hijo") REFERENCES "usuario_hijo"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "hijo_documento" ADD CONSTRAINT "fk_hijo_doc_identidad" FOREIGN KEY ("id_doc_identidad") REFERENCES "doc_identidad"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "horario_dias" ADD CONSTRAINT "fk_horario_dias_horario" FOREIGN KEY ("id_horario") REFERENCES "horario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "horario_registro" ADD CONSTRAINT "fk_horario_registro_empleado" FOREIGN KEY ("id_empleado") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "horario_registro" ADD CONSTRAINT "fk_horario_registro_horario" FOREIGN KEY ("id_horario") REFERENCES "horario"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "justificacion" ADD CONSTRAINT "fk_justificacion_empleado" FOREIGN KEY ("id_empleado") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "justificacion" ADD CONSTRAINT "fk_justificacion_respondio" FOREIGN KEY ("id_respondio") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "justificacion" ADD CONSTRAINT "fk_justificacion_supervisor" FOREIGN KEY ("id_supervisor") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "justificacion_dia" ADD CONSTRAINT "fk_dia_justificacion" FOREIGN KEY ("id_justificacion") REFERENCES "justificacion"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "meta" ADD CONSTRAINT "fk_meta_campana" FOREIGN KEY ("id_campana") REFERENCES "campana"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "meta" ADD CONSTRAINT "fk_meta_empleado" FOREIGN KEY ("id_empleado") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "meta" ADD CONSTRAINT "fk_meta_rol" FOREIGN KEY ("id_rol") REFERENCES "rol"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "meta_historial" ADD CONSTRAINT "fk_meta_historial_empleado" FOREIGN KEY ("id_empleado") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "meta_historial" ADD CONSTRAINT "fk_meta_historial_meta" FOREIGN KEY ("id_meta") REFERENCES "meta"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "recibos_honorarios" ADD CONSTRAINT "fk_recibo_empleado" FOREIGN KEY ("id_empleado") REFERENCES "usuario"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "reporte_diario_empleado" ADD CONSTRAINT "fk_reporte_empleado" FOREIGN KEY ("id_empleado") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "tarea" ADD CONSTRAINT "fk_tarea_categoria" FOREIGN KEY ("id_categoria") REFERENCES "tarea_categoria"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "tarea" ADD CONSTRAINT "fk_tarea_creador" FOREIGN KEY ("id_creador") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "tarea" ADD CONSTRAINT "fk_tarea_empleado" FOREIGN KEY ("id_empleado") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "tarea_comentario" ADD CONSTRAINT "fk_tarea_comentario_empleado" FOREIGN KEY ("id_empleado") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "tarea_comentario" ADD CONSTRAINT "fk_tarea_comentario_tarea" FOREIGN KEY ("id_tarea") REFERENCES "tarea"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "tarea_evidencia" ADD CONSTRAINT "fk_evidencia_tarea" FOREIGN KEY ("id_tarea") REFERENCES "tarea"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "tarea_historial" ADD CONSTRAINT "fk_tarea_historial_empleado" FOREIGN KEY ("id_empleado") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "tarea_historial" ADD CONSTRAINT "fk_tarea_historial_tarea" FOREIGN KEY ("id_tarea") REFERENCES "tarea"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "usuario_banco" ADD CONSTRAINT "fk_banco_banco" FOREIGN KEY ("id_banco") REFERENCES "banco"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "usuario_banco" ADD CONSTRAINT "fk_banco_usuario" FOREIGN KEY ("id_empleado") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "usuario_contacto" ADD CONSTRAINT "fk_contacto_usuario" FOREIGN KEY ("id_empleado") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "usuario_detalle" ADD CONSTRAINT "fk_detalle_campana" FOREIGN KEY ("id_campana") REFERENCES "campana"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "usuario_detalle" ADD CONSTRAINT "fk_detalle_distrito" FOREIGN KEY ("id_distrito") REFERENCES "distrito"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "usuario_detalle" ADD CONSTRAINT "fk_detalle_horario" FOREIGN KEY ("id_horario") REFERENCES "horario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "usuario_detalle" ADD CONSTRAINT "fk_detalle_nacionalidad" FOREIGN KEY ("id_nacionalidad") REFERENCES "nacionalidad"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "usuario_detalle" ADD CONSTRAINT "fk_detalle_rol" FOREIGN KEY ("id_rol") REFERENCES "rol"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "usuario_detalle" ADD CONSTRAINT "fk_detalle_tipo_empleado" FOREIGN KEY ("id_tipo_empleado") REFERENCES "tipo_empleado"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "usuario_detalle" ADD CONSTRAINT "fk_detalle_usuario" FOREIGN KEY ("id_empleado") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "usuario_hijo" ADD CONSTRAINT "fk_hijo_usuario" FOREIGN KEY ("id_empleado") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "usuario_identidad" ADD CONSTRAINT "fk_identidad_doc" FOREIGN KEY ("id_doc_identidad") REFERENCES "doc_identidad"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "usuario_identidad" ADD CONSTRAINT "fk_identidad_usuario" FOREIGN KEY ("id_empleado") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "usuario_practicante" ADD CONSTRAINT "fk_practicante_carrera" FOREIGN KEY ("id_carrera") REFERENCES "carrera"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "usuario_practicante" ADD CONSTRAINT "fk_practicante_ciclo" FOREIGN KEY ("id_ciclo") REFERENCES "ciclo"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "usuario_practicante" ADD CONSTRAINT "fk_practicante_instituto" FOREIGN KEY ("id_instituto") REFERENCES "instituto"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "usuario_practicante" ADD CONSTRAINT "fk_practicante_usuario" FOREIGN KEY ("id_empleado") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "factura_pago" ADD CONSTRAINT "fk_factura_empleado" FOREIGN KEY ("id_empleado") REFERENCES "usuario"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "chat_participante" ADD CONSTRAINT "fk_chat_part_conv" FOREIGN KEY ("id_conversacion") REFERENCES "chat_conversacion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_participante" ADD CONSTRAINT "fk_chat_part_user" FOREIGN KEY ("id_empleado") REFERENCES "usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_mensaje" ADD CONSTRAINT "fk_chat_msg_conv" FOREIGN KEY ("id_conversacion") REFERENCES "chat_conversacion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_mensaje" ADD CONSTRAINT "fk_chat_msg_user" FOREIGN KEY ("id_remitente") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_mensaje" ADD CONSTRAINT "fk_chat_msg_respuesta" FOREIGN KEY ("id_respuesta_a") REFERENCES "chat_mensaje"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_adjunto" ADD CONSTRAINT "fk_chat_adj_msg" FOREIGN KEY ("id_mensaje") REFERENCES "chat_mensaje"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_reaccion" ADD CONSTRAINT "fk_chat_reacc_msg" FOREIGN KEY ("id_mensaje") REFERENCES "chat_mensaje"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_reaccion" ADD CONSTRAINT "fk_chat_reacc_user" FOREIGN KEY ("id_empleado") REFERENCES "usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chiste" ADD CONSTRAINT "chiste_id_empleado_fkey" FOREIGN KEY ("id_empleado") REFERENCES "usuario_detalle"("id_empleado") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notificacion" ADD CONSTRAINT "fk_notificacion_usuario" FOREIGN KEY ("id_empleado") REFERENCES "usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;
