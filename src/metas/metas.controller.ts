import {
  Body, Controller, ForbiddenException, Get, Put, Query,
  UsePipes, ValidationPipe,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { MetaService } from './metas.service';
import { MetaMensualDto } from './dto/meta.dto';

@Controller('meta')
export class MetaController {
  constructor(private readonly metaService: MetaService) {}

  @Get('mensual')
  async get(@Query('anio') anio?: string, @Query('mes') mes?: string) {
    const now = new Date();
    const a = Number(anio) || now.getFullYear();
    const m = Number(mes) || now.getMonth() + 1;
    return this.metaService.get(a, m);
  }

  @Put('mensual')
  @UsePipes(new ValidationPipe({ transform: true }))
  async set(
    @CurrentUser() user: { id: string; rol: string },
    @Body() dto: MetaMensualDto,
  ) {
    const rol = String(user?.rol ?? '').toLowerCase();
    if (!rol.includes('admin')) {
      throw new ForbiddenException(
        'Solo el administrador puede cambiar la meta mensual',
      );
    }
    return this.metaService.upsert(dto, Number(user.id));
  }
}