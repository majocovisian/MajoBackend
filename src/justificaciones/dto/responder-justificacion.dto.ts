import { IsString, IsOptional, MaxLength } from 'class-validator';

// DTO para aprobar/rechazar (solo Admin); comentario opcional
export class ResponderJustificacionDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  comentario_admin?: string;
}
