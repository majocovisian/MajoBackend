import { IsString, IsOptional, MaxLength } from 'class-validator';

export class ResponderJustificacionDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  comentario_admin?: string;
}
