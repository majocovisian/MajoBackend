import {
  IsOptional,
  IsString,
  IsDateString,
  MaxLength,
  IsNumber,
} from 'class-validator';

export class UpdateUsuarioDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  nombres?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  apellidos?: string;

  @IsOptional()
  @IsDateString()
  fecha_nacimiento?: string;

  @IsOptional()
  @IsString()
  direccion?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  url_foto_perfil?: string | null;

  @IsOptional()
  @IsNumber()
  id_nacionalidad?: number;

  @IsOptional()
  @IsNumber()
  id_distrito?: number;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  correo_personal?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  telefono?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  whatsapp?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  telefono_emergencia?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  contacto_emergencia?: string;

  @IsOptional()
  @IsNumber()
  id_doc_identidad?: number;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  numero_documento?: string;

  @IsOptional()
  @IsDateString()
  fecha_emision?: string;

  @IsOptional()
  @IsDateString()
  fecha_vencimiento?: string;

  @IsOptional()
  @IsNumber()
  id_banco?: number;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  numero_cuenta?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  cci?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3)
  tipo_moneda?: string;

  @IsOptional()
  @IsNumber()
  id_tipo_empleado?: number;

  @IsOptional()
  @IsNumber()
  id_campana?: number;

  @IsOptional()
  @IsNumber()
  id_horario?: number;

  @IsOptional()
  @IsNumber()
  id_ciclo?: number;
}
