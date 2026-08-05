// src/equipos/dto/fusionar-equipos.dto.ts
import { IsString, IsNotEmpty, IsArray } from 'class-validator';

export class FusionarEquiposDto {
  @IsString()
  @IsNotEmpty()
  nombre: string = '';

  @IsArray()
  @IsString({ each: true })
  equipoIds: string[] = [];
}
