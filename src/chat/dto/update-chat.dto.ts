import { IsString } from 'class-validator';

export class EditarMensajeDto {
  @IsString()
  texto!: string;
}
