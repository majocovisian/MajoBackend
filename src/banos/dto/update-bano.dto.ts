import { PartialType } from '@nestjs/mapped-types';
import { CreateBanoDto } from './create-bano.dto';
import { IsEnum, IsOptional } from 'class-validator';

export enum EstadoBanoBackend {
  DISPONIBLE = 'disponible',
  OCUPADO = 'ocupado',
  MANTENIMIENTO = 'mantenimiento',
}

export class UpdateBanoDto extends PartialType(CreateBanoDto) {
  @IsEnum(EstadoBanoBackend)
  @IsOptional()
  estado?: EstadoBanoBackend;
}
