import { IsInt, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { ActualizarMensajeDto } from './actualizar-mensaje.dto';

// DTOs de los eventos del gateway que hasta ahora recibían un objeto
// literal sin tipar (`data: { id_conversacion: number }`) - el
// ValidationPipe global de Nest solo corre sobre controladores REST, así
// que estos payloads de socket nunca pasaban por ninguna validación.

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
