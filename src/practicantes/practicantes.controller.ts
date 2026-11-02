import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { PracticanteService } from './practicantes.service';

@Controller('practicante')
export class PracticanteController {
  constructor(private readonly service: PracticanteService) {}

  private idDe(user: JwtPayload): bigint {
    return BigInt(user.id_empleado ?? user.id);
  }

  @Get('estado')
  estado(@CurrentUser() user: JwtPayload) {
    return this.service.estado(this.idDe(user));
  }

  @Post('entrada')
  entrada(@CurrentUser() user: JwtPayload) {
    return this.service.entrada(this.idDe(user));
  }

  @Post('pausa')
  pausa(@CurrentUser() user: JwtPayload, @Body() body?: { tipo?: string }) {
    const tipo = ['break', 'almuerzo', 'bano', 'parar_horas'].includes(
      body?.tipo ?? '',
    )
      ? (body!.tipo as any)
      : 'parar_horas';
    return this.service.parar(this.idDe(user), tipo);
  }

  @Post('reanudar')
  reanudar(@CurrentUser() user: JwtPayload) {
    return this.service.reanudar(this.idDe(user));
  }

  @Post('finalizar-dia')
  finalizarDia(@CurrentUser() user: JwtPayload) {
    return this.service.finalizarDia(this.idDe(user));
  }

  @Get('estadisticas')
  estadisticas(
    @CurrentUser() user: JwtPayload,
    @Query('periodo') periodo?: string,
  ) {
    return this.service.estadisticas(this.idDe(user), periodo);
  }
}
