// src/catalogos/roles/roles.controller.ts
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
import { RolesService } from './roles.service';

@Controller('roles')
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Public()
  @Get()
  findAll() {
    return this.rolesService.findAll();
  }

  @Public()
  @Post()
  create(@Body() dto: { nombre: string; descripcion?: string }) {
    return this.rolesService.create(dto);
  }

  @Public()
  @Put(':id')
  update(
    @Param('id') id: string,
    @Body() dto: { nombre: string; descripcion?: string },
  ) {
    return this.rolesService.update(id, dto);
  }

  @Public()
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.rolesService.remove(id);
  }
}
