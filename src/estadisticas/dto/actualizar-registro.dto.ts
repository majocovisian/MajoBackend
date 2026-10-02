import {
  IsBoolean,
  IsIn,
  IsISO8601,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export class ActualizarRegistroDto {
  @IsOptional() @IsISO8601() entrada?: string;
  @IsOptional() @IsISO8601() inicio_break?: string;
  @IsOptional() @IsISO8601() fin_break?: string;
  @IsOptional() @IsISO8601() inicio_almuerzo?: string;
  @IsOptional() @IsISO8601() fin_almuerzo?: string;
  @IsOptional() @IsISO8601() salida?: string;

  @IsOptional() @IsInt() @Min(0) @Type(() => Number) tardanza_minutos?: number;
  @IsOptional()
  @IsInt()
  @Min(0)
  @Type(() => Number)
  horas_laborales_minutos?: number;
  @IsOptional()
  @IsInt()
  @Min(0)
  @Type(() => Number)
  horas_extras_minutos?: number;
  @IsOptional()
  @IsInt()
  @Min(0)
  @Type(() => Number)
  horas_faltantes_minutos?: number;
  @IsOptional() @IsInt() @Min(0) @Type(() => Number) exceso_break?: number;
  @IsOptional() @IsInt() @Min(0) @Type(() => Number) exceso_almuerzo?: number;
  @IsOptional() @IsInt() @Min(0) @Type(() => Number) exceso_bano?: number;

  @IsOptional()
  @IsIn(['puntual', 'tardanza', 'falta', 'incompleto', 'justificado'])
  estado?: string;
  @IsOptional() @IsBoolean() @Type(() => Boolean) justificado?: boolean;
  @IsOptional() @IsBoolean() @Type(() => Boolean) es_feriado?: boolean;
  @IsOptional() @IsBoolean() @Type(() => Boolean) es_no_laborable?: boolean;
  @IsOptional() @IsString() observacion?: string;
  // Edición masiva: el servidor exige que el día sea del horario actual del empleado.
  @IsOptional() @IsBoolean() @Type(() => Boolean) masivo?: boolean;

  @IsOptional()
  @IsString()
  @Matches(/^\d+$/, { message: 'id_feriado debe ser numérico' })
  id_feriado?: string;

  @IsOptional() @IsString() id_empleado?: string;
  @IsOptional() @IsString() fecha?: string;
}
