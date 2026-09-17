import {
  IsString,
  IsOptional,
  IsBoolean,
  IsDateString,
  MaxLength,
} from 'class-validator';

export class ActualizarMensajeDto {
  @IsString()
  @IsOptional()
  @MaxLength(5000)
  texto?: string;

  @IsBoolean()
  @IsOptional()
  anulado?: boolean;

  @IsDateString()
  @IsOptional()
  fijado_en?: string;
}
