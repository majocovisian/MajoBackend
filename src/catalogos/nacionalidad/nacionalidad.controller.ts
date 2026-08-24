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
import { NacionalidadService } from './nacionalidad.service';

@Controller('catalogos/nacionalidad')
export class NacionalidadController {
  constructor(private readonly service: NacionalidadService) {}

  @Public()
  @Get()
  findAll() {
    return this.service.findAll();
  }

  @Public()
  @Post()
  create(@Body() dto: { nombre: string; codigo_iso?: string }) {
    return this.service.create(dto);
  }

  @Public()
  @Put(':id')
  update(
    @Param('id') id: string,
    @Body() dto: { nombre?: string; codigo_iso?: string; activo?: boolean },
  ) {
    return this.service.update(id, dto);
  }

  @Public()
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
