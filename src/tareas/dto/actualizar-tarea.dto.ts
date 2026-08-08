import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class EntregarTareaDto {
  @IsString()
  @IsNotEmpty()
  comentario: string;

  @IsString()
  @IsNotEmpty()
  evidenciaNombre: string;
}

export class ComentarioTareaDto {
  @IsString()
  @IsNotEmpty()
  comentario: string;
}