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
import { PlantaService } from './planta.service';

@Controller('catalogos/planta')
export class PlantaController {
  constructor(private readonly service: PlantaService) {}

  @Public()
  @Get()
  findAll() {
    return this.service.findAll();
  }

  @Public()
  @Post()
  create(@Body() dto: { nombre: string }) {
    return this.service.create(dto);
  }

  @Public()
  @Put(':id')
  update(
    @Param('id') id: string,
    @Body() dto: { nombre?: string; activo?: boolean },
  ) {
    return this.service.update(id, dto);
  }

  @Public()
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
