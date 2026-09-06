export interface MensajePayload {
  id: number;
  id_conversacion: number;
  id_remitente: number;
  texto?: string;
  editado: boolean;
  anulado: boolean;
  fijado_en?: Date;
  id_respuesta_a?: number;
  respuesta_original_eliminada: boolean;
  creado_en: Date;
  remitente: {
    id: number;
    usuario: string;
    nombres: string;
    apellidos: string;
    url_foto_perfil?: string;
  };
  adjuntos?: {
    id: number;
    nombre: string;
    tipo: string;
    url: string;
    size?: number;
  }[];
  reacciones?: {
    id: number;
    emoji: string;
    id_empleado: number;
  }[];
}

export interface ConversacionPayload {
  id: number;
  tipo: string;
  nombre?: string;
  url_avatar?: string;
  fijado: boolean;
  notificaciones_activas: boolean;
  ultimo_mensaje?: MensajePayload;
  no_leidos: number;
  participantes: number[];
}
