import { IsArray, IsInt } from 'class-validator';

export class AgregarMiembrosDto {
  @IsArray()
  @IsInt({ each: true })
  participantes: number[];
}
