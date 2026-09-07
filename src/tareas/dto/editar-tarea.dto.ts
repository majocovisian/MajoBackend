import {
  IsOptional,
  IsString,
  IsIn,
  IsDateString,
  IsInt,
  Min,
  Max,
  MaxLength,
} from 'class-validator';

export class EditarTareaDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  titulo?: string;

  @IsOptional()
  @IsString()
  descripcion?: string;

  @IsOptional()
  @IsString()
  entregableEsperado?: string;

  @IsOptional()
  @IsString()
  categoria?: string;

  @IsOptional()
  @IsIn(['baja', 'media', 'alta', 'critica'])
  prioridad?: string;

  @IsOptional()
  @IsDateString()
  fechaVencimiento?: string;

  @IsOptional()
  @IsIn([
    'pendiente',
    'en_progreso',
    'en_revision',
    'devuelta',
    'completada',
    'cancelada',
  ])
  estado?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  progreso?: number;
}