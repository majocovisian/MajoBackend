import { PartialType } from '@nestjs/mapped-types';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { PATRON_COLOR } from '../dto/bases.dto';
import {
  NIVELES,
  SECCIONES,
  type Nivel,
  type Seccion,
} from './accesos.service';
import { CATALOGOS_COLUMNA } from './catalogos-columna';

export class ColumnaDto {
  @Matches(/^c_[a-z0-9]{6,20}$/, { message: 'Columna no válida' })
  id: string;

  @IsString()
  @Matches(/\S/, { message: 'Todas las columnas necesitan un nombre' })
  @MaxLength(60)
  nombre: string;

  @IsIn(['texto', 'seleccion', 'comentario'])
  tipo: 'texto' | 'seleccion' | 'comentario';

  @ValidateIf((c: ColumnaDto) => c.tipo === 'seleccion')
  @IsIn(Object.keys(CATALOGOS_COLUMNA), {
    message: 'Elige la sección de Formularios RRHH de cada seleccionable',
  })
  catalogo?: string;
}

export class CrearPlantillaDto {
  @IsString()
  @Matches(/\S/, { message: 'El nombre es obligatorio' })
  @MaxLength(60)
  nombre: string;

  @Matches(PATRON_COLOR, { message: 'Color no válido, usa el formato #RRGGBB' })
  color: string;

  @IsArray()
  @ArrayMinSize(1, { message: 'Agrega al menos una columna' })
  @ArrayMaxSize(40, { message: 'Máximo 40 columnas por plantilla' })
  @ValidateNested({ each: true })
  @Type(() => ColumnaDto)
  columnas: ColumnaDto[];

  @IsOptional()
  @IsInt()
  @Min(1)
  id_campana?: number | null;
}

export class ActualizarPlantillaDto extends PartialType(CrearPlantillaDto) {}

export class ListarFilasDto {
  @IsOptional()
  @IsInt()
  @Type(() => Number)
  @Min(1)
  page?: number;

  @IsOptional()
  @IsInt()
  @Type(() => Number)
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Hoja no válida' })
  @IsISO8601({ strict: true })
  hoja?: string;
}

export class GuardarFilaDto {
  @IsObject()
  datos: Record<string, unknown>;

  @IsOptional()
  @IsInt()
  @Type(() => Number)
  @Min(1)
  id_usuario?: number;
}

export class PermisoDto {
  @IsInt()
  @Min(1)
  id_usuario: number;

  @IsIn(SECCIONES)
  seccion: Seccion;

  @IsIn(NIVELES)
  nivel: Nivel;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsInt({ each: true })
  @Min(0, { each: true })
  seguimientos?: number[];
}

export class CrearTablaDto {
  @IsString()
  @Matches(/\S/, { message: 'El nombre de la tabla es obligatorio' })
  @MaxLength(60)
  nombre: string;

  @IsInt({ message: 'Elige la persona asignada' })
  @Min(1)
  id_responsable: number;
}
