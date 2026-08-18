import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateFeriadoDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fecha: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fecha_fin?: string;

  @IsString()
  @IsNotEmpty()
  nombre: string;

  @IsOptional()
  @IsString()
  descripcion?: string;

  @IsOptional()
  @IsIn(['feriado', 'no_laborable', 'jornada_parcial'])
  tipo?: string;

  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  aplica_todos?: boolean;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  id_empleados?: string[];

  @IsOptional()
  @IsString()
  id_empleado?: string;

  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  es_medio_dia?: boolean;

  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  hora_limite?: string;

  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  horas_extras_aplica?: boolean;

  @IsOptional()
  @IsIn(['simple', 'doble', 'triple'])
  horas_extras_tipo?: string;

  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  requiere_autorizacion?: boolean;
}
