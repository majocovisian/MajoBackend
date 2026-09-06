import { IsString, IsOptional } from 'class-validator';

export class EditarGrupoDto {
  @IsString()
  @IsOptional()
  nombre?: string;

  @IsString()
  @IsOptional()
  url_avatar?: string;
}
