import { IsNotEmpty, IsString } from 'class-validator';

export class OcuparBanoDto {
  @IsNotEmpty()
  @IsString()
  id_bano: string;
}
