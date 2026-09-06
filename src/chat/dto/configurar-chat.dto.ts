import { IsBoolean } from 'class-validator';

export class ConfigurarChatDto {
  @IsBoolean()
  valor: boolean;
}
