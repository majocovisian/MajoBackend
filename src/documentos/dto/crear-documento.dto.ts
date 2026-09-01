// src/documentos/dto/crear-documento.dto.ts
import { IsOptional, IsString } from 'class-validator';

export class CrearDocumentoDto {
  @IsOptional()
  @IsString()
  categoria?: string;
}
