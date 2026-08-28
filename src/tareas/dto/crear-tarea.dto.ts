import { IsArray, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CrearTareaDto {
  @IsString()
  @IsNotEmpty()
  titulo: string;

  @IsString()
  @IsOptional()
  descripcion?: string;

  @IsString()
  @IsOptional()
  categoria?: string;

  @IsString()
  @IsOptional()
  prioridad?: string;

  @IsString()
  @IsOptional()
  fechaVencimiento?: string;

  @IsString()
  @IsOptional()
  entregableEsperado?: string;

  @IsArray()
  @IsNotEmpty()
  asignadosIds: (string | number)[];

  @IsOptional()
  creadorId?: string | number;
}
