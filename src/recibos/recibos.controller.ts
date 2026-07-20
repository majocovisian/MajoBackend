// src/recibos/recibos.controller.ts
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
import { RecibosService } from 'src/recibos/recibos.service';
import { DeclararReciboDto } from 'src/recibos/dto/declarar-recibo.dto';

@Controller('recibos')
@UseGuards(JwtAuthGuard)
export class RecibosController {
  constructor(private readonly recibosService: RecibosService) {}

  @Get()
  listar(@CurrentUser() user: JwtPayload) {
    return this.recibosService.listarMisRecibos(BigInt(user.id_empleado));
  }

  @Post()
  declarar(@CurrentUser() user: JwtPayload, @Body() dto: DeclararReciboDto) {
    return this.recibosService.declararRecibo(BigInt(user.id_empleado), dto);
  }

  @Delete(':id')
  eliminar(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.recibosService.eliminarRecibo(
      BigInt(user.id_empleado),
      BigInt(id),
    );
  }
}
