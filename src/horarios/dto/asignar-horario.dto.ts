import { IsNotEmpty, IsOptional, IsDateString } from 'class-validator';

export class AsignarHorarioDto {
  @IsNotEmpty()
  id_empleado: string;

  @IsNotEmpty()
  id_horario: string;

  @IsOptional()
  @IsDateString()
  fecha_inicio?: string;
}
