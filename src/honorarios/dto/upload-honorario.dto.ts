import { IsInt, IsOptional, IsString, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';

export class UploadHonorarioDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  mes!: number;

  @Type(() => Number)
  @IsInt()
  @Min(2020)
  @Max(2100)
  anio!: number;

  @IsOptional()
  @IsString()
  empleadoId?: string;
}
