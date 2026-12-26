import {
  IsString,
  IsOptional,
  IsDateString,
  MaxLength,
} from 'class-validator';

export class ActualizarMensajeDto {
  @IsString()
  @IsOptional()
  @MaxLength(5000)
  texto?: string;

  @IsDateString()
  @IsOptional()
  fijado_en?: string;
}
