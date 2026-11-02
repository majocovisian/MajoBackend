import { IsInt, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class MetaMensualDto {
  @IsInt()
  @Type(() => Number)
  anio: number;

  @IsInt()
  @Type(() => Number)
  @Min(1)
  @Max(12)
  mes: number;

  @IsInt()
  @Type(() => Number)
  @Min(1)
  @Max(100000)
  valor: number;
}