// src/banos/banos.controller.ts
import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  UploadedFile,
  UseInterceptors,
  Req,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname } from 'path';
import { IsString, IsNotEmpty } from 'class-validator';
import { BanosService } from './banos.service';
import { CrearBanoDto } from './dto/crear-bano.dto';
import { EditarBanoDto } from './dto/editar-bano.dto';

class OcuparBanoDto {
  @IsNotEmpty()
  @IsString()
  id_bano: string;
}

const storageBanos = diskStorage({
  destination: './uploads/banos',
  filename: (_req, file, cb) => {
    const uniqueName = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, uniqueName + extname(file.originalname));
  },
});

@Controller('banos')
export class BanosController {
  constructor(private readonly banosService: BanosService) {}

  @Get()
  listar() {
    return this.banosService.listarBanos();
  }

  // ✅ Fallback REST para ocupar/liberar (el socket es la vía principal)
  @Post('ocupar')
  ocupar(@Req() req: any, @Body() dto: OcuparBanoDto) {
    return this.banosService.ocuparBano(
      BigInt(dto.id_bano),
      BigInt(req.user.id),
    );
  }

  @Post('liberar')
  liberar(@Req() req: any) {
    return this.banosService.liberarBano(BigInt(req.user.id));
  }

  @Get('exceso-diario/:idEmpleado')
  excesoDiario(@Param('idEmpleado') idEmpleado: string) {
    return this.banosService.obtenerExcesoDiario(BigInt(idEmpleado));
  }

  @Post()
  @UseInterceptors(FileInterceptor('imagen', { storage: storageBanos }))
  crear(
    @Body() dto: CrearBanoDto,
    @UploadedFile() archivo: Express.Multer.File | undefined,
  ) {
    return this.banosService.crearBano(dto, archivo);
  }

  @Put(':id')
  @UseInterceptors(FileInterceptor('imagen', { storage: storageBanos }))
  editar(
    @Param('id') id: string,
    @Body() dto: EditarBanoDto,
    @UploadedFile() archivo: Express.Multer.File | undefined,
  ) {
    return this.banosService.editarBano(BigInt(id), dto, archivo);
  }

  @Delete(':id')
  eliminar(@Param('id') id: string) {
    return this.banosService.eliminarBano(BigInt(id));
  }

  @Post('liberacion-automatica')
  liberacionAutomatica() {
    return this.banosService.procesarLiberacionAutomatica();
  }
}
