import {
  Body,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { CurrentUser } from '../../../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../../auth/interfaces/jwt-payload.interface';
import { Public } from '../../../auth/decorators/public.decorator';
import { CatalogoBaseService } from './catalogo-base.service';
import type { CatalogoDto } from './catalogo-base.service';

export abstract class CatalogoBaseController {
  protected constructor(private readonly service: CatalogoBaseService) {}

  private exigirGestor(user: JwtPayload) {
    if (user.rol !== 'Admin' && user.rol !== 'Supervisor') {
      throw new ForbiddenException('No puedes modificar los catálogos');
    }
  }

  @Public()
  @Get()
  findAll() {
    return this.service.findAll();
  }

  @Post()
  create(@CurrentUser() user: JwtPayload, @Body() dto: CatalogoDto) {
    this.exigirGestor(user);
    return this.service.create(dto);
  }

  @Put(':id')
  update(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: CatalogoDto,
  ) {
    this.exigirGestor(user);
    return this.service.update(id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    this.exigirGestor(user);
    return this.service.remove(id);
  }
}
