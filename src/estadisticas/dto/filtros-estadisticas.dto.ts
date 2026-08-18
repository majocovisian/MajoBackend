import {
  IsInt,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  Min,
  Max,
} from 'class-validator';
import { Type } from 'class-transformer';

export class FiltrosEstadisticasDto {
  // ✅ FIX: solo dígitos → evita BigInt('abc') = 500
  @IsOptional()
  @IsString()
  @Matches(/^\d+$/, { message: 'empleadoId debe ser numérico' })
  empleadoId?: string;

  @IsOptional()
  @IsIn(['activos', 'inactivos', 'todos'])
  estado?: string = 'activos';

  @IsOptional()
  @IsString()
  @Matches(/^\d+$/, { message: 'id_campana debe ser numérico' })
  id_campana?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d+$/, { message: 'id_rol debe ser numérico' })
  id_rol?: string;

  @IsInt() @Min(1) @Max(12) @Type(() => Number) mes: number;
  @IsInt() @Min(2020) @Max(2050) @Type(() => Number) anio: number;
}
