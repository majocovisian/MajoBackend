import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsArray,
  IsNumber,
  IsIn,
  Min,
  ArrayMinSize,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateEquipoDto {
  @IsString()
  @IsNotEmpty()
  nombre: string;

  @IsString()
  @IsNotEmpty()
  @IsIn(['Activo', 'Inactivo'])
  estado: string;

  @Type(() => Number)
  @IsNumber()
  @Min(1)
  supervisorId: number;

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

  // ✅✅ Validación: mínimo 1 empleado al crear
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1, { message: 'Selecciona al menos un empleado' })
  @IsNumber({}, { each: true })
  @Min(1, { each: true })
  miembroIds?: number[];
}