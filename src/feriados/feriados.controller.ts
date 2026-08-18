import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { FeriadosService } from './feriados.service';
import { CreateFeriadoDto } from './dto/create-feriado.dto';
import { UpdateFeriadoDto } from './dto/update-feriado.dto';

@Controller('feriados')
export class FeriadosController {
  constructor(private readonly service: FeriadosService) {}

  @Get()
  listar(@Query('desde') desde?: string, @Query('hasta') hasta?: string) {
    return this.service.findAll(desde, hasta);
  }

  @Get('empleados')
  empleados() {
    return this.service.listarEmpleados();
  }

  @Get('fecha/:fecha')
  porFecha(
    @Param('fecha') fecha: string,
    @Query('idEmpleado') idEmpleado?: string,
  ) {
    return this.service.getFeriadoDe(fecha, idEmpleado);
  }

  @Get(':id')
  uno(@Param('id') id: string) {
    return this.service.findById(id);
  }

  @Post()
  crear(@Body() dto: CreateFeriadoDto) {
    return this.service.create(dto);
  }

  @Put('grupo/:id')
  editarGrupo(@Param('id') id: string, @Body() dto: CreateFeriadoDto) {
    return this.service.updateGrupo(id, dto);
  }

  @Put(':id')
  editar(@Param('id') id: string, @Body() dto: UpdateFeriadoDto) {
    return this.service.update(id, dto);
  }

  @Delete('grupo/:id')
  eliminarGrupo(@Param('id') id: string) {
    return this.service.removeGrupo(id);
  }

  @Delete(':id')
  eliminar(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
