import {
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

const HORA_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export class HorarioDiaDto {
  @IsInt()
  @Type(() => Number)
  dia_semana: number;

  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  es_laborable?: boolean;

  @IsOptional()
  @IsString()
  @Matches(HORA_RE)
  hora_entrada?: string;

  @IsOptional()
  @IsString()
  @Matches(HORA_RE)
  hora_salida?: string;
}

export class CreateHorarioDto {
  @IsString()
  @IsNotEmpty()
  nombre: string;

  @IsString()
  @Matches(HORA_RE)
  hora_entrada: string;

  @IsString()
  @Matches(HORA_RE)
  hora_salida: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => HorarioDiaDto)
  dias?: HorarioDiaDto[];
}
