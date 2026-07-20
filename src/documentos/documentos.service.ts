// src/documentos/documentos.service.ts
import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { CrearDocumentoDto } from 'src/documentos/dto/crear-documento.dto';

@Injectable()
export class DocumentosService {
  constructor(private readonly prisma: PrismaService) {}

  // Lista todos los documentos del empleado autenticado
  async listarMisDocumentos(idEmpleado: bigint) {
    return this.prisma.documentos.findMany({
      where: { id_empleado: idEmpleado },
      orderBy: { fecha_subida: 'desc' },
    });
  }

  // Registra un nuevo documento en la BD (después de subirlo a storage)
  async crearDocumento(idEmpleado: bigint, dto: CrearDocumentoDto) {
    return this.prisma.documentos.create({
      data: {
        id_empleado: idEmpleado,
        nombre_archivo: dto.nombre_archivo,
        categoria: dto.categoria,
        ruta_archivo: dto.ruta_archivo,
        peso_bytes: BigInt(dto.peso_bytes),
      },
    });
  }

  // Elimina un documento solo si pertenece al empleado (seguridad)
  async eliminarDocumento(idEmpleado: bigint, docId: bigint) {
    return this.prisma.documentos.delete({
      where: { id: docId, id_empleado: idEmpleado },
    });
  }
}
