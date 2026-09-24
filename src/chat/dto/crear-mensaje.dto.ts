import {
  IsString,
  IsOptional,
  IsInt,
  IsArray,
  ValidateNested,
  MaxLength,
  ArrayMaxSize,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';

export class CrearAdjuntoDto {
  @IsString()
  @MaxLength(255)
  nombre: string;

  @IsString()
  @MaxLength(255)
  tipo: string;

  @IsString()
  @MaxLength(500)
  url: string;

  @IsOptional()
  @Transform(({ value }) => (value == null ? value : String(value)))
  @IsString()
  size?: string;
}

export class CrearMensajeDto {
  @Type(() => Number)
  @IsInt()
  id_conversacion: number;

  @IsString()
  @IsOptional()
  @MaxLength(5000)
  texto?: string;

  @Type(() => Number)
  @IsInt()
  @IsOptional()
  id_respuesta_a?: number;

  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CrearAdjuntoDto)
  @IsOptional()
  adjuntos?: CrearAdjuntoDto[];
}
