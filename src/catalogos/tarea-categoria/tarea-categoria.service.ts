import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { CatalogosGateway } from '../../core/common/catalogos-gateway/catalogos.gateway';
import { CatalogoBaseService } from '../../core/common/catalogo-base/catalogo-base.service';

@Injectable()
export class TareaCategoriaService extends CatalogoBaseService {
  constructor(prisma: PrismaService, gateway: CatalogosGateway) {
    super(prisma, gateway, {
      modelo: 'tarea_categoria',
      evento: 'tarea-categoria',
      camposExtra: [{ nombre: 'descripcion', vacio: 'falsy' }],
      mensajes: {
        yaExiste: (n) => `La categoría '${n}' ya existe.`,
        yaExisteOtro: (n) => `Ya existe otra categoría con el nombre '${n}'.`,
        noEncontrado: (id) => `Categoría con ID ${id} no encontrada`,
        eliminado: 'Categoría eliminada correctamente',
        enUso: 'No se puede eliminar: hay tareas asignadas.',
      },
    });
  }
}
