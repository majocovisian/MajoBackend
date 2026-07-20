import { IsString, IsOptional, IsNotEmpty } from 'class-validator';

export class CreateBanoDto {
  @IsString()
  @IsNotEmpty()
  nombre: string;

  @IsString()
  @IsNotEmpty()
  piso: string; // En BD es String

  @IsString()
  @IsOptional()
  url_imagen?: string | null;
}
