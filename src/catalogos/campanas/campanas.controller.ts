// src/catalogos/campanas/campanas.controller.ts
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
import { CampanasService } from './campanas.service';

@Controller('campanas')
export class CampanasController {
  constructor(private readonly campanasService: CampanasService) {}

  @Public()
  @Get()
  findAll() {
    return this.campanasService.findAll();
  }

  @Public()
  @Post()
  create(@Body() dto: { nombre: string; descripcion?: string }) {
    return this.campanasService.create(dto);
  }

  @Public()
  @Put(':id')
  update(
    @Param('id') id: string,
    @Body() dto: { nombre: string; descripcion?: string },
  ) {
    return this.campanasService.update(id, dto);
  }

  @Public()
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.campanasService.remove(id);
  }
}
