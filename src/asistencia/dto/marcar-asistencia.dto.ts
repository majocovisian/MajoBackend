// src/asistencia/dto/marcar-asistencia.dto.ts
import { IsEnum, IsNotEmpty } from 'class-validator';

export enum AccionAsistencia {
  ENTRADA = 'entrada',
  BREAK_START = 'break_start',
  BREAK_FIN = 'break_fin',
  ALMUERZO_START = 'almuerzo_start',
  ALMUERZO_FIN = 'almuerzo_fin',
  BANO_START = 'baño_start',
  BANO_FIN = 'baño_fin',
  SALIDA = 'salida',
}

export class MarcarAsistenciaDto {
  @IsEnum(AccionAsistencia, {
    message: `La acción debe ser una de: ${Object.values(AccionAsistencia).join(', ')}`,
  })
  @IsNotEmpty({ message: 'La acción es requerida' })
  accion!: AccionAsistencia;
}
