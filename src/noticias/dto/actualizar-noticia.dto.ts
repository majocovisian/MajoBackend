import { PartialType } from '@nestjs/mapped-types';
import { CrearNoticiaDto } from './crear-noticia.dto';

export class ActualizarNoticiaDto extends PartialType(CrearNoticiaDto) {}