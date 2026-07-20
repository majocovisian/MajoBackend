// src/documentos/dto/crear-documento.dto.ts
import { IsString, IsNotEmpty, IsNumber, Min } from 'class-validator';

export class CrearDocumentoDto {
  @IsString()
  @IsNotEmpty({ message: 'El nombre del archivo es requerido' })
  nombre_archivo!: string;

  @IsString()
  @IsNotEmpty({ message: 'La categoría es requerida' })
  categoria!: string; // Contrato, CV, Identidad, etc.

  @IsString()
  @IsNotEmpty({ message: 'La ruta del archivo es requerida' })
  ruta_archivo!: string; // URL S3 o path local

  @IsNumber({}, { message: 'El peso debe ser numérico' })
  @Min(0, { message: 'El peso no puede ser negativo' })
  peso_bytes!: number;
}
