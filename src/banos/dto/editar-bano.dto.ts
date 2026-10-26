import { IsOptional, IsString } from 'class-validator';

export class EditarBanoDto {
  @IsOptional()
  @IsString()
  nombre?: string;

  @IsOptional()
  @IsString()
  piso?: string;

  @IsOptional()
  @IsString()
  estado?: string;

  @IsOptional()
  @IsString()
  eliminar_imagen?: string;
}
