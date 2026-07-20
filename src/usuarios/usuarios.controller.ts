// src/usuarios/usuarios.controller.ts
import { Controller, Get } from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator';
import { UsuariosService } from './usuarios.service';

@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly usuariosService: UsuariosService) {}

  /**
   * ✅ PÚBLICA: Lista supervisores activos para asignar equipos
   * GET /api/usuarios/supervisores
   */
  @Public()
  @Get('supervisores')
  getSupervisores() {
    return this.usuariosService.getSupervisores();
  }

  /**
   * ✅ PÚBLICA: Lista empleados disponibles (excluye admins/supervisores)
   * GET /api/usuarios/empleados/disponibles
   */
  @Public()
  @Get('empleados/disponibles')
  getEmpleadosDisponibles() {
    return this.usuariosService.getEmpleadosDisponibles();
  }

  /**
   * ✅ PÚBLICA: Lista todos los roles del sistema
   * GET /api/usuarios/roles
   */
  @Public()
  @Get('roles')
  getRoles() {
    return this.usuariosService.getRoles();
  }
}
