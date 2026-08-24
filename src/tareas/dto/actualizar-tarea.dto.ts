import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class EntregarTareaDto {
  @IsString() 
  @IsNotEmpty()
  comentario: string;

  @IsString() 
  @IsOptional()
  evidenciaNombre?: string;
}

export class ComentarioTareaDto {
  @IsString()
  @IsOptional()
  comentario: string;
}