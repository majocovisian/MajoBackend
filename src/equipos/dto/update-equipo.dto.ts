// Alternativa sin PartialType (más verbosa pero cero errores de lint)
import { IsString, IsOptional } from 'class-validator';

export class UpdateEquipoDto {
  @IsString()
  @IsOptional()
  nombre?: string;

  @IsString()
  @IsOptional()
  campania?: string;

  @IsString()
  @IsOptional()
  estado?: string;

  @IsString()
  @IsOptional()
  supervisorId?: string;

  @IsString()
  @IsOptional()
  objetivo?: string;

  @IsString()
  @IsOptional()
  descripcion?: string;

  @IsString()
  @IsOptional()
  turno?: string;

  @IsString()
  @IsOptional()
  ubicacion?: string;

  @IsOptional()
  miembroIds?: number[];
}
