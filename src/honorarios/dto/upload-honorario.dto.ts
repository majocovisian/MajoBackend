import { IsInt, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';

export class UploadHonorarioDto {
  mes!: number;
  anio!: number;
  empleadoId?: string;
}
