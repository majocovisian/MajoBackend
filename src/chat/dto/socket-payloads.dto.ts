import {
  IsInt,
  IsNotEmpty,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ActualizarMensajeDto } from './actualizar-mensaje.dto';


export class MarcarLeidoDto {
  @Type(() => Number)
  @IsInt()
  id_conversacion: number;

  @Type(() => Number)
  @IsInt()
  id_mensaje: number;
}

export class EscribiendoDto {
  @Type(() => Number)
  @IsInt()
  id_conversacion: number;
}

export class EliminarConversacionDto {
  @Type(() => Number)
  @IsInt()
  id_conversacion: number;
}

export class ActualizarMensajePayloadDto {
  @Type(() => Number)
  @IsInt()
  id_mensaje: number;

  @ValidateNested()
  @Type(() => ActualizarMensajeDto)
  datos: ActualizarMensajeDto;
}

export class ReaccionDto {
  @Type(() => Number)
  @IsInt()
  id_mensaje: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(10)
  emoji: string;
}
