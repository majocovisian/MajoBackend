import { IsString, IsOptional, IsIn, IsInt, Matches } from 'class-validator';

export class ActualizarComisionDto {
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9]{8,9}$/, {
    message: 'El DNI debe tener entre 8 y 9 caracteres (letras o números)',
  })
  dni_cliente?: string;

  @IsOptional()
  @IsString()
  nombre_cliente?: string;

  @IsOptional()
  @IsInt()
  id_campana?: number;

  @IsOptional()
  @IsIn(['firmado', 'validado', 'cierre_completo', 'cancelada'])
  estado?: string;
}
