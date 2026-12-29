import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export const MAX_REGISTROS_POR_ASIGNACION = 20000;

export const PATRON_NUMERO = /^\d{6,15}$/;

export class VerificarNumerosDto {
  @IsArray()
  @ArrayMaxSize(MAX_REGISTROS_POR_ASIGNACION)
  @Matches(PATRON_NUMERO, { each: true, message: 'Número no válido' })
  numeros: string[];
}

export class RegistroBaseDto {
  @Matches(PATRON_NUMERO, { message: 'Número no válido' })
  numero: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  dni?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  nombre?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  fibra?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  operador?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  fecha_planificacion?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  fecha_texto?: string;

  @IsOptional()
  @IsInt()
  @Type(() => Number)
  @Min(1)
  id_estado?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  observaciones?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  nombre_archivo?: string;
}

export class ListarRegistrosDto {
  @IsOptional()
  @IsInt()
  @Type(() => Number)
  @Min(1)
  page?: number;

  @IsOptional()
  @IsInt()
  @Type(() => Number)
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @Matches(/^(sin-estado|\d+)$/, { message: 'Estado no válido' })
  estado?: string;

  @IsOptional()
  @Matches(/^(sin|\d{1,15})$/, { message: 'Seguimiento no válido' })
  seguimiento?: string;

  @IsOptional()
  @IsInt()
  @Type(() => Number)
  @Min(1)
  id_asesor?: number;

  @IsOptional()
  @IsInt()
  @Type(() => Number)
  @Min(1)
  id_supervisor?: number;

  @IsOptional()
  @IsISO8601({ strict: true })
  desde?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  hasta?: string;

  @IsOptional()
  @IsIn(['actualizado'])
  orden?: 'actualizado';

  @IsOptional()
  @IsIn(['si'])
  con_formulario?: 'si';

  @IsOptional()
  @IsIn(['si'])
  general?: 'si';

  @IsOptional()
  @IsIn(['si', 'no'])
  canceladas?: 'si' | 'no';

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Hoja no válida' })
  @IsISO8601({ strict: true })
  hoja?: string;

  @IsOptional()
  @Matches(/^\d{1,15}(,\d{1,15}){0,99}$/, { message: 'Registros no válidos' })
  ids?: string;
}

export const PATRON_COLOR = /^#[0-9A-Fa-f]{6}$/;

export class CrearEstadoDto {
  @IsString()
  @Matches(/\S/, { message: 'El nombre es obligatorio' })
  @MaxLength(60)
  nombre: string;

  @Matches(PATRON_COLOR, { message: 'Color no válido, usa el formato #RRGGBB' })
  color: string;
}

export class ActualizarEstadoDto {
  @IsOptional()
  @IsString()
  @Matches(/\S/, { message: 'El nombre es obligatorio' })
  @MaxLength(60)
  nombre?: string;

  @IsOptional()
  @Matches(PATRON_COLOR, { message: 'Color no válido, usa el formato #RRGGBB' })
  color?: string;

  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}

export class OrdenEstadosDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @IsInt({ each: true })
  @Min(1, { each: true })
  ids: number[];
}

export class ReasignarMasivoDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(1000)
  @IsInt({ each: true })
  @Min(1, { each: true })
  ids: number[];

  @IsInt()
  @Type(() => Number)
  @Min(1)
  id_asesor: number;
}

export class EditarSeguimientoDto {
  @ValidateIf((_, valor) => valor !== null)
  @IsInt()
  @Min(1)
  seguimiento: number | null;
}

export class DiasPermitidosDto {
  @IsArray()
  @ArrayMaxSize(366)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { each: true, message: 'Fecha no válida' })
  @IsISO8601({ strict: true }, { each: true })
  fechas: string[];
}

export class VentasDesdeDto {
  @ValidateIf((_, valor) => valor !== null)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Fecha no válida' })
  @IsISO8601({ strict: true })
  desde: string | null;
}

export class EditarRegistroDto {
  @ValidateIf((_, valor) => valor !== null)
  @IsInt()
  @Type(() => Number)
  @Min(1)
  id_estado: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  observacion?: string;
}

export class ReasignarRegistroDto {
  @IsInt()
  @Type(() => Number)
  @Min(1)
  id_asesor: number;
}

export class CrearComentarioDto {
  @IsString()
  @MaxLength(2000)
  @Matches(/\S/, { message: 'El comentario está vacío' })
  texto: string;
}

export class AsignacionAsesorDto {
  @IsInt()
  @Type(() => Number)
  @Min(1)
  id_asesor: number;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => RegistroBaseDto)
  registros: RegistroBaseDto[];
}

export class AsignarRegistrosDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => AsignacionAsesorDto)
  asignaciones: AsignacionAsesorDto[];
}
