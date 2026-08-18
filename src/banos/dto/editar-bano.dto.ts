// src/banos/dto/editar-bano.dto.ts
import { IsOptional, IsString } from 'class-validator';

export class EditarBanoDto {
  @IsOptional()
  @IsString()
  nombre?: string;

  @IsOptional()
  @IsString()
  piso?: string;

  @IsOptional()
  @IsString()
  estado?: string;
}
