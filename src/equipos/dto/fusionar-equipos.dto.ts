// src/equipos/dto/fusionar-equipos.dto.ts
import { IsString, IsNotEmpty, IsArray } from 'class-validator';

export class FusionarEquiposDto {
  @IsString()
  @IsNotEmpty()
  nombre: string = ''; // ✅ Seguro para el linter

  @IsArray()
  @IsString({ each: true })
  supervisoresIds: string[] = []; // ✅ Array vacío por defecto
}
