import { Module } from '@nestjs/common';
import { RolesController } from './roles.controller';
import { RolesService } from './roles.service';
import { CatalogosGatewayModule } from '../../core/common/catalogos-gateway/catalogos-gateway.module';

@Module({
  imports: [CatalogosGatewayModule],
  controllers: [RolesController],
  providers: [RolesService],
  exports: [RolesService],
})
export class RolesModule {}
