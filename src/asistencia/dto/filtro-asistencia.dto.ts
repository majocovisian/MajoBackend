// src/asistencia/dto/filtro-asistencia.dto.ts
import { IsInt, IsOptional, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';

export class FiltroAsistenciaDto {
  // Mes (1-12). Opcional: si no se envía, usa el mes actual en el servicio
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'El mes debe ser un número entero' })
  @Min(1, { message: 'Mes mínimo: 1' })
  @Max(12, { message: 'Mes máximo: 12' })
  mes?: number;

  // Año. Opcional: si no se envía, usa el año actual en el servicio
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'El año debe ser un número entero' })
  @Min(2020, { message: 'Año mínimo: 2020' })
  @Max(2030, { message: 'Año máximo: 2030' })
  anio?: number;
}
