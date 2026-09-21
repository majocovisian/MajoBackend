import { IsOptional, IsString } from 'class-validator';

export class CrearDocumentoDto {
  @IsOptional()
  @IsString()
  categoria?: string;
}
