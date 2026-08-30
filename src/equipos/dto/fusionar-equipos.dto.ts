import { IsString, IsNotEmpty, IsArray, IsNumber, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class FusionarEquiposDto {
  @IsString()
  @IsNotEmpty()
  nombre: string;

  @IsArray()
  @IsNumber({}, { each: true })
  @Min(1, { each: true })
  @Type(() => Number)
  equipoIds: number[];
}
