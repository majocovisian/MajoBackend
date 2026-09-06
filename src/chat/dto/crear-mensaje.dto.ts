import {
  IsString,
  IsOptional,
  IsInt,
  IsArray,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CrearAdjuntoDto {
  @IsString()
  nombre: string;

  @IsString()
  tipo: string;

  @IsString()
  url: string;

  @IsOptional()
  @IsString()
  size?: string;
}

export class CrearMensajeDto {
  @Type(() => Number)
  @IsInt()
  id_conversacion: number;

  @IsString()
  @IsOptional()
  texto?: string;

  @Type(() => Number)
  @IsInt()
  @IsOptional()
  id_respuesta_a?: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CrearAdjuntoDto)
  @IsOptional()
  adjuntos?: CrearAdjuntoDto[];
}
