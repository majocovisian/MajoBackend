// src/features/documentos/controllers/documentos.controller.ts
import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { CurrentUser } from 'src/auth/decorators/current-user.decorator';
import type { JwtPayload } from 'src/auth/interfaces/jwt-payload.interface';
import { DocumentosService } from 'src/documentos/documentos.service';
import { CrearDocumentoDto } from 'src/documentos/dto/crear-documento.dto';


@Controller('documentos')
@UseGuards(JwtAuthGuard)
export class DocumentosController {
  constructor(private readonly documentosService: DocumentosService) {}

  @Get()
  listar(@CurrentUser() user: JwtPayload) {
    return this.documentosService.listarMisDocumentos(BigInt(user.id_empleado));
  }

  @Post()
  crear(@CurrentUser() user: JwtPayload, @Body() dto: CrearDocumentoDto) {
    return this.documentosService.crearDocumento(BigInt(user.id_empleado), dto);
  }

  @Delete(':id')
  eliminar(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.documentosService.eliminarDocumento(
      BigInt(user.id_empleado),
      BigInt(id),
    );
  }
}
