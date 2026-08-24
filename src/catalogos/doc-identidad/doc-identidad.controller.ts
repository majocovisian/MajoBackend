import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
} from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';
import { DocIdentidadService } from './doc-identidad.service';

@Controller('catalogos/doc-identidad')
export class DocIdentidadController {
  constructor(private readonly service: DocIdentidadService) {}

  @Public()
  @Get()
  findAll() {
    return this.service.findAll();
  }

  @Public()
  @Post()
  create(@Body() dto: { nombre: string; cantidad_caracteres?: number }) {
    return this.service.create(dto);
  }

  @Public()
  @Put(':id')
  update(
    @Param('id') id: string,
    @Body()
    dto: { nombre?: string; cantidad_caracteres?: number; activo?: boolean },
  ) {
    return this.service.update(id, dto);
  }

  @Public()
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
