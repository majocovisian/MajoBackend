import {
  Body, Controller, Delete, Get, Param, Post, Put,
  UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { mkdirSync } from 'fs';
import { join } from 'path';
import { BanosService } from './banos.service';
import { CreateBanoDto } from './dto/create-bano.dto';
import { UpdateBanoDto } from './dto/update-bano.dto';
import { Public } from '../common/decorators/public.decorator';

@Public()
@Controller('banos')
export class BanosController {
  constructor(private readonly banosService: BanosService) {}

  @Get()
  findAll() { return this.banosService.findAll(); }

  @Post()
  @UseInterceptors(FileInterceptor('imagen', {
    storage: diskStorage({
      destination: (_req, _file, cb) => {
        const dir = join(process.cwd(), 'uploads', 'banos');
        mkdirSync(dir, { recursive: true });
        cb(null, dir);
      },
      filename: (_req, file, cb) => {
        const seguro = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
        cb(null, `${Date.now()}_${seguro}`);
      },
    }),
    limits: { fileSize: 10 * 1024 * 1024 },
  }))
  create(@Body() dto: CreateBanoDto, @UploadedFile() imagen?: any) {
    const url_imagen = imagen
      ? `/uploads/banos/${imagen.filename}`
      : '/images/bano-1.jpg';
    return this.banosService.create({ ...dto, url_imagen });
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() dto: UpdateBanoDto) {
    return this.banosService.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.banosService.remove(id);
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