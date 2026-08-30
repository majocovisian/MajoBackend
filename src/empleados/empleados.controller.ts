import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Public } from '../common/decorators/public.decorator';
import { EmpleadosService } from './empleados.service';

@Controller('empleados')
export class EmpleadosController {
  constructor(private readonly service: EmpleadosService) {}

  @Public()
  @Get('catalogos')
  catalogos() {
    return this.service.catalogos();
  }

  @UseGuards(JwtAuthGuard)
  @Get()
  lista() {
    return this.service.findAll();
  }

  @UseGuards(JwtAuthGuard)
  @Post()
  crear(@Body() dto: any) {
    return this.service.crearDirecto(dto);
  }

  @UseGuards(JwtAuthGuard)
  @Put(':id')
  actualizar(@Param('id') id: string, @Body() dto: any) {
    return this.service.actualizar(id, dto);
  }

  @UseGuards(JwtAuthGuard)
  @Delete(':id')
  desactivar(@Param('id') id: string) {
    return this.service.desactivar(id);
  }
}
