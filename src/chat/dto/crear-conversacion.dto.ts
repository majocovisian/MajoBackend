import { IsString, IsOptional, IsInt, IsArray, IsEnum } from 'class-validator';

export enum TipoConversacion {
  DIRECTO = 'directo',
  GRUPO = 'grupo',
}

export class CrearConversacionDto {
  @IsEnum(TipoConversacion)
  tipo: TipoConversacion;

  @IsString()
  @IsOptional()
  nombre?: string; // Solo para grupos

  @IsArray()
  @IsInt({ each: true })
  participantes: number[]; // Array de IDs de empleados

  @IsString()
  @IsOptional()
  url_avatar?: string;
}
