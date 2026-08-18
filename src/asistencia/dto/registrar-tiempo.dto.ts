// src/asistencia/dto/registrar-tiempo.dto.ts
import { IsEnum, IsNotEmpty } from 'class-validator';

export enum TipoMarca {
  ENTRADA = 'entrada',
  INICIO_BREAK = 'inicio_break',
  FIN_BREAK = 'fin_break',
  INICIO_ALMUERZO = 'inicio_almuerzo',
  FIN_ALMUERZO = 'fin_almuerzo',
  SALIDA = 'salida',
}

export class RegistrarTiempoDto {
  @IsEnum(TipoMarca)
  tipo: TipoMarca;
}
