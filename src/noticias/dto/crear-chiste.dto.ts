import { IsString, IsNotEmpty } from 'class-validator';

export class CrearChisteDto {
  @IsString()
  @IsNotEmpty()
  text: string;
}