import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Put,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { VendedorVodafoneDto } from './dto/vendedor-vodafone.dto';
import { exigirAdmin } from './exigir-admin';
import { VendedoresVodafoneService } from './vendedores-vodafone.service';

@Controller('bases/vendedores-vodafone')
export class VendedoresVodafoneController {
  constructor(private readonly service: VendedoresVodafoneService) {}

  @Get('ids')
  ids() {
    return this.service.ids();
  }

  @Get()
  listar(@CurrentUser() user: JwtPayload) {
    exigirAdmin(user);
    return this.service.listar();
  }

  @Put(':id')
  cambiar(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: VendedorVodafoneDto,
  ) {
    exigirAdmin(user);
    return this.service.cambiar(id, dto.activo, dto.seguimientos);
  }
}
