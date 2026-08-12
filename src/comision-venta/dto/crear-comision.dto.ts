import { IsString, IsOptional, IsIn, IsInt } from 'class-validator';

export class CrearComisionDto {
  @IsString()
  dni_cliente: string;

  @IsString()
  nombre_cliente: string;

  @IsOptional()
  @IsInt()
  id_campana?: number;

  @IsOptional()
  @IsIn(['firmado', 'cierre_completo', 'cancelada'])
  estado?: string;
}
