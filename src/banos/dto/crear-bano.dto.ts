// src/banos/dto/crear-bano.dto.ts
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CrearBanoDto {
  @IsNotEmpty()
  @IsString()
  nombre: string;

  @IsNotEmpty()
  @IsString()
  piso: string;

  @IsOptional()
  @IsString()
  estado?: string;
}
