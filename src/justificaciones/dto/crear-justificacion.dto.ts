import { IsString, IsOptional, IsDateString, MaxLength } from 'class-validator';

// DTO para crear una justificacion (campos de texto; el archivo va por FileInterceptor aparte)
export class CrearJustificacionDto {
  @IsString()
  id_empleado: string; // String desde FormData; se convierte a BigInt en el servicio

  @IsString()
  @MaxLength(50)
  tipo_justificacion: string; // Categoria: Enfermedad, Tramite, Permiso, Otro

  @IsDateString()
  fecha_inicio: string; // ISO YYYY-MM-DD

  @IsDateString()
  fecha_fin: string; // ISO YYYY-MM-DD

  @IsString()
  @MaxLength(1000)
  motivo: string; // Detalle / texto libre

  @IsOptional()
  @IsString()
  @MaxLength(500)
  observacion?: string;
}
