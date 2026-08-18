import { IsISO8601, IsOptional, IsString, Matches } from 'class-validator';

export class FiltrosEstadisticasDiariasDto {
  @IsOptional()
  @IsString()
  @Matches(/^\d+$/, { message: 'empleadoId debe ser numérico' })
  empleadoId?: string;

  @IsOptional() @IsISO8601() desde?: string; // YYYY-MM-DD
  @IsOptional() @IsISO8601() hasta?: string; // YYYY-MM-DD (el servicio valida desde <= hasta)
}
