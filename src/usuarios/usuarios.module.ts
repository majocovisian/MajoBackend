import { Module } from '@nestjs/common';
import { UsuariosController } from './usuarios.controller';
import { UsuariosService } from './usuarios.service';
import { PerfilGateway } from './usuarios.gateway';

@Module({
  controllers: [UsuariosController],
  providers: [UsuariosService, PerfilGateway],
  exports: [PerfilGateway],
})
export class UsuariosModule {}
