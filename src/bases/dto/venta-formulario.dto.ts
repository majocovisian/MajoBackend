import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

const mayus = ({ value }: { value: unknown }) =>
  typeof value === 'string'
    ? value.replace(/\s+/g, ' ').trim().toUpperCase()
    : value;

const vacioANulo = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? null : value;

const mayusONulo = ({ value }: { value: unknown }) => {
  const v = vacioANulo({ value });
  return typeof v === 'string'
    ? v.replace(/\s+/g, ' ').trim().toUpperCase()
    : v;
};

const PATRON_MOVIL = /^[67]\d{8}$/;
const PATRON_FECHA = /^\d{4}-\d{2}-\d{2}$/;

export class GuardarVentaFormularioDto {
  @IsInt() @Min(1) id_supervisor: number;
  @IsInt() @Min(1) id_agente: number;
  @IsOptional() @IsInt() @Min(1) id_estado?: number;

  @ValidateIf((_, valor) => valor !== undefined && valor !== null)
  @IsInt()
  @Min(1)
  seguimiento?: number | null;

  @Transform(mayus)
  @IsString()
  @MinLength(1)
  @MaxLength(250)
  nombre_comercial: string;

  @Transform(mayus)
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  codigo_asesor: string;

  @Matches(PATRON_FECHA, { message: 'Fecha de recupero no válida' })
  fecha_recupero: string;

  @IsInt() @Min(1) id_tipo_cliente: number;
  @IsInt() @Min(1) id_tipo_documento: number;

  @Transform(mayus)
  @IsString()
  @MinLength(1)
  @MaxLength(20)
  nro_documento: string;

  @Transform(mayus)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  nombre_cliente: string;

  @Matches(PATRON_FECHA, { message: 'Fecha de nacimiento no válida' })
  fecha_nacimiento: string;

  @IsOptional()
  @Transform(vacioANulo)
  @IsEmail({}, { message: 'Email no válido' })
  @MaxLength(150)
  email?: string | null;

  @IsOptional()
  @Transform(mayusONulo)
  @IsString()
  @MaxLength(100)
  operador_donante?: string | null;

  @Matches(PATRON_MOVIL, { message: 'Móvil de contacto no válido' })
  movil_contacto: string;

  @IsOptional() @IsInt() @Min(1) id_entidad_bancaria?: number | null;

  @IsOptional()
  @Transform(mayusONulo)
  @IsString()
  @MaxLength(34)
  cuenta?: string | null;

  @Transform(mayus)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  direccion: string;

  @IsInt() @Min(1) id_provincia: number;

  @Transform(mayus)
  @IsString()
  @MinLength(1)
  @MaxLength(150)
  localidad: string;

  @IsOptional()
  @Transform(vacioANulo)
  @Matches(PATRON_MOVIL, { message: 'Móvil de contacto 2 no válido' })
  movil_contacto_2?: string | null;

  @IsOptional()
  @Transform(mayusONulo)
  @IsString()
  @MaxLength(200)
  cambio_titularidad_nombre?: string | null;
}
