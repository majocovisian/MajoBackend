import {
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { HorarioDiaDto } from './create-horario.dto';

const HORA_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export class UpdateHorarioDto {
  @IsOptional()
  @IsString()
  nombre?: string;

  @IsOptional()
  @IsString()
  @Matches(HORA_RE)
  hora_entrada?: string;

  @IsOptional()
  @IsString()
  @Matches(HORA_RE)
  hora_salida?: string;

  @IsOptional()
  @IsString()
  @IsIn(['activo', 'inactivo'])
  estado?: string;

  // Desde qué fecha (YYYY-MM-DD) rigen los `dias` editados. Por defecto, hoy (Lima).
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fecha_vigencia?: string;

  // Confirma que se reemplacen versiones programadas a futuro.
  @IsOptional()
  @IsBoolean()
  confirmar_reemplazo?: boolean;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => HorarioDiaDto)
  dias?: HorarioDiaDto[];
}
