import {
  IsString,
  IsOptional,
  IsNumber,
  IsIn,
  Min,
  IsArray,
} from 'class-validator';
import { Type } from 'class-transformer';

export class UpdateEquipoDto {
  @IsOptional()
  @IsString()
  nombre?: string;

  @IsOptional()
  @IsString()
  @IsIn(['Activo', 'Inactivo'])
  estado?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  supervisorId?: number;

  @IsOptional()
  @IsString()
  objetivo?: string;

  @IsOptional()
  @IsString()
  descripcion?: string;

  @IsOptional()
  @IsString()
  turno?: string;

  @IsOptional()
  @IsString()
  ubicacion?: string;

  @IsOptional()
  @IsArray()
  @IsNumber({}, { each: true })
  @Min(1, { each: true })
  miembroIds?: number[];
}
