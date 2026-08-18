import {
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { HorarioDiaDto } from './create-horario.dto';

const HORA_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export class UpdateHorarioDto {
  @IsOptional()
  @IsString()
  nombre?: string;

  @IsOptional()
  @IsString()
  @Matches(HORA_RE)
  hora_entrada?: string;

  @IsOptional()
  @IsString()
  @Matches(HORA_RE)
  hora_salida?: string;

  @IsOptional()
  @IsString()
  @IsIn(['activo', 'inactivo'])
  estado?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => HorarioDiaDto)
  dias?: HorarioDiaDto[];
}
