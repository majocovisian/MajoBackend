import { IsString, IsNotEmpty, IsOptional, IsInt, IsEnum, Min, IsDateString } from 'class-validator';

export class CrearNoticiaDto {
  @IsString()
  @IsNotEmpty()
  titulo: string;

  @IsString()
  @IsNotEmpty()
  descripcion: string;

  @IsOptional()
  @IsString()
  imageUrl?: string;

  @IsEnum(['Alta', 'Media', 'Baja'])
  importancia: 'Alta' | 'Media' | 'Baja';

  @IsInt()
  @Min(1)
  posicion: number;

  @IsOptional()
  @IsDateString()
  fechaVencimiento?: string;
}