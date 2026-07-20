import { Controller, Get, Post, Put, Body, Param } from '@nestjs/common';
import { BanosService } from './banos.service';
import { CreateBanoDto } from './dto/create-bano.dto';
import { UpdateBanoDto } from './dto/update-bano.dto';
import { Public } from '../common/decorators/public.decorator';

@Public()
@Controller('banos')
export class BanosController {
  constructor(private readonly banosService: BanosService) {}

  @Get()
  findAll() {
    return this.banosService.findAll();
  }

  @Post()
  create(@Body() dto: CreateBanoDto) {
    return this.banosService.create(dto);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() dto: UpdateBanoDto) {
    return this.banosService.update(id, dto);
  }

  @Post(':id/ocupar')
  ocupar(@Param('id') id: string, @Body() body: { empleadoId: string }) {
    return this.banosService.ocuparBano(id, body.empleadoId);
  }

  @Post(':id/liberar')
  liberar(@Param('id') id: string, @Body() body: { empleadoId: string }) {
    return this.banosService.liberarBano(id, body.empleadoId);
  }

  @Post(':id/mantenimiento')
  mantenimiento(@Param('id') id: string) {
    return this.banosService.mantenimientoBano(id);
  }
}
