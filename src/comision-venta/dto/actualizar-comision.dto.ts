import { IsString, IsOptional, IsIn, IsInt } from 'class-validator';

export class ActualizarComisionDto {
  @IsOptional()
  @IsString()
  dni_cliente?: string;

  @IsOptional()
  @IsString()
  nombre_cliente?: string;

  @IsOptional()
  @IsInt()
  id_campana?: number;

  @IsOptional()
  @IsIn(['firmado', 'cierre_completo', 'cancelada'])
  estado?: string;
}
