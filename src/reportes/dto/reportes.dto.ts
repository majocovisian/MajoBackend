import {
  IsOptional,
  IsString,
  IsArray,
  IsIn,
  IsNumber,
  IsDateString,
} from 'class-validator';
import { Type } from 'class-transformer';

export class ReporteDiarioDto {
  @IsOptional()
  @IsDateString()
  fecha?: string;

  @IsOptional()
  @IsIn(['activo', 'inactivo', 'todos'])
  estado?: string = 'activo';
}

export class ReporteMensualDto {
  @IsNumber()
  @Type(() => Number)
  mes: number;

  @IsNumber()
  @Type(() => Number)
  anio: number;

  @IsOptional()
  @IsArray()
  empleadosIds?: string[];

  @IsOptional()
  @IsIn(['activo', 'inactivo', 'todos'])
  estado?: string = 'activo';
}

export class ReporteVentasDto {
  @IsIn(['dia', 'mes'])
  tipoPeriodo: 'dia' | 'mes';

  @IsString()
  @IsOptional()
  fecha?: string;

  @IsOptional()
  @IsArray()
  empleadosIds?: string[];

  @IsOptional()
  @IsArray()
  estados?: string[];

  @IsOptional()
  @IsIn(['activo', 'inactivo', 'todos'])
  estadoEmpleados?: string;
}
