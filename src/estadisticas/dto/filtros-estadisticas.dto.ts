import { IsInt, IsOptional, IsString, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';

// DTO para validar los filtros de busqueda de estadisticas mensuales
export class FiltrosEstadisticasDto {
  @IsOptional()
  @IsString()
  empleadoId?: string; // String porque viene de URL y Prisma BigInt lo parsea despues

  @IsInt()
  @Min(1)
  @Max(12)
  @Type(() => Number)
  mes: number;

  @IsInt()
  @Min(2020)
  @Max(2050)
  @Type(() => Number)
  anio: number;
}
