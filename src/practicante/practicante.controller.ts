import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { CurrentUser } from 'src/auth/decorators/current-user.decorator';
import type { JwtPayload } from 'src/auth/interfaces/jwt-payload.interface';
import { PracticanteService } from './practicante.service';

@Controller('practicante')
@UseGuards(JwtAuthGuard)
export class PracticanteController {
  constructor(private readonly service: PracticanteService) { }

  private idDe(user: JwtPayload): bigint {
    return BigInt((user as any).id_empleado ?? (user as any).id);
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
  pausa(
    @CurrentUser() user: JwtPayload,
    @Body() body?: { tipo?: string },
  ) {
    // ✅✅ Guarda el TIPO de pausa: break | almuerzo | bano
    const tipo = ['break', 'almuerzo', 'bano'].includes(body?.tipo ?? '')
      ? (body!.tipo as 'break' | 'almuerzo' | 'bano')
      : 'pausa';
    return this.service.parar(this.idDe(user), tipo);
  }

  @Post('parar-horas')
  pararHoras(@CurrentUser() user: JwtPayload) {
    return this.service.parar(this.idDe(user), 'parar_horas');
  }

  @Post('finalizar-dia')
  finalizarDia(@CurrentUser() user: JwtPayload) {
    return this.service.finalizarDia(this.idDe(user));
  }

  @Get('estadisticas')
  estadisticas(@CurrentUser() user: JwtPayload, @Query('periodo') periodo?: string) {
    return this.service.estadisticas(this.idDe(user), periodo);
  }
}