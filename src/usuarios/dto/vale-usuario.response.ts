export class ValeUsuarioResponse {
  id: string;
  usuario: string;
  correo_empresarial: string | null;
  estado: string;
  ultimo_login: string | null;
  creado_en: string;

  // Personales
  nombres: string;
  apellidos: string;
  fecha_nacimiento: string | null;
  direccion: string | null;
  url_foto_perfil: string | null;
  nacionalidad: string | null;
  distrito: string | null;
  fecha_ingreso: string;

  // Contacto
  correo_personal: string | null;
  telefono: string | null;
  whatsapp: string | null;
  telefono_emergencia: string | null;
  contacto_emergencia: string | null;

  // Identidad
  tipo_documento: string | null;
  numero_documento: string | null;
  fecha_emision: string | null;
  fecha_vencimiento: string | null;

  // Banco
  banco: string | null;
  numero_cuenta: string | null;
  cci: string | null;
  tipo_moneda: string | null;

  // Laboral
  rol: string;
  campana: string | null;
  tipo_empleado: string | null;
  horario: string | null;

  // Practicante (nullable)
  practicante: {
    institucion: string;
    carrera: string;
    fecha_inicio: string;
    fecha_fin: string;
  } | null;

  // Hijos
  hijos: Array<{
    id: string;
    nombres: string;
    apellidos: string;
    fecha_nacimiento: string;
  }>;
}
