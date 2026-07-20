// src/equipos/dto/create-equipo.dto.ts
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsArray,
  IsNumber,
} from 'class-validator';

export class CreateEquipoDto {
  @IsString()
  @IsNotEmpty()
  nombre: string = ''; // ✅ Inicializado, no necesita '!'

  @IsString()
  @IsNotEmpty()
  campania: string = ''; // ✅ Eliminado '!', inicializado

  @IsString()
  @IsNotEmpty()
  estado: string = ''; // ✅ Eliminado '!', inicializado

  @IsString()
  @IsNotEmpty()
  supervisorId: string = ''; // ✅ Eliminado '!', inicializado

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

  @IsArray()
  @IsNumber({}, { each: true })
  @IsOptional()
  miembroIds?: number[];
}
