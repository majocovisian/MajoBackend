import { IsString, IsOptional, IsBoolean, IsDateString } from 'class-validator';

export class ActualizarMensajeDto {
  @IsString()
  @IsOptional()
  texto?: string;

  @IsBoolean()
  @IsOptional()
  anulado?: boolean;

  @IsDateString()
  @IsOptional()
  fijado_en?: string;
}
