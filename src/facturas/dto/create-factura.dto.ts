import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateFacturaDto {
  @IsString()
  @IsNotEmpty()
  id_empleado: string;

  @IsString()
  @IsOptional()
  @MaxLength(20)
  mes_facturacion?: string;

  @IsString()
  @IsOptional()
  @MaxLength(30)
  periodo?: string;
}
