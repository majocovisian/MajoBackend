import { Body, Delete, Get, Param, Post, Put } from '@nestjs/common';
import { Public } from '../../../auth/decorators/public.decorator';
import { CatalogoBaseService } from './catalogo-base.service';
import type { CatalogoDto } from './catalogo-base.service';

export abstract class CatalogoBaseController {
  protected constructor(private readonly service: CatalogoBaseService) {}

  @Public()
  @Get()
  findAll() {
    return this.service.findAll();
  }

  @Post()
  create(@Body() dto: CatalogoDto) {
    return this.service.create(dto);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() dto: CatalogoDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
