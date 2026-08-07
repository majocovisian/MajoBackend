import { IsISO8601, IsOptional, IsString } from 'class-validator';

// DTO para la edicion manual de horarios (Lapiz)
export class ActualizarRegistroDto {
  @IsOptional()
  @IsISO8601()
  entrada?: string;

  @IsOptional()
  @IsISO8601()
  inicio_break?: string;

  @IsOptional()
  @IsISO8601()
  fin_break?: string;

  @IsOptional()
  @IsISO8601()
  inicio_almuerzo?: string;

  @IsOptional()
  @IsISO8601()
  fin_almuerzo?: string;

  @IsOptional()
  @IsISO8601()
  salida?: string;

  @IsOptional()
  @IsString()
  observacion?: string;
}
