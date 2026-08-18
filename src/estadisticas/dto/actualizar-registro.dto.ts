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
  // ====== Marcas horarias (opcionales) ======
  @IsOptional() @IsISO8601() entrada?: string;
  @IsOptional() @IsISO8601() inicio_break?: string;
  @IsOptional() @IsISO8601() fin_break?: string;
  @IsOptional() @IsISO8601() inicio_almuerzo?: string;
  @IsOptional() @IsISO8601() fin_almuerzo?: string;
  @IsOptional() @IsISO8601() salida?: string;

  // ====== Métricas (el admin puede sobreescribirlas) ======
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

  // ✅ FIX: enum cerrado (antes aceptaba cualquier string y corrompía el estado)
  @IsOptional()
  @IsIn(['puntual', 'tardanza', 'falta', 'incompleto', 'justificado'])
  estado?: string;

  @IsOptional() @IsBoolean() @Type(() => Boolean) justificado?: boolean;
  @IsOptional() @IsBoolean() @Type(() => Boolean) es_feriado?: boolean;
  @IsOptional() @IsBoolean() @Type(() => Boolean) es_no_laborable?: boolean;

  @IsOptional() @IsString() observacion?: string;

  // ✅ FIX: solo dígitos (evita crash de BigInt → 500)
  @IsOptional()
  @IsString()
  @Matches(/^\d+$/, { message: 'id_feriado debe ser numérico' })
  id_feriado?: string;
}
