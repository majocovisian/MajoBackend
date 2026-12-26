import 'reflect-metadata';
import { ActualizarMensajePayloadDto } from './dto/socket-payloads.dto';
import { ForbiddenException, NotFoundException, BadRequestException, ValidationPipe } from '@nestjs/common';
import { ChatService } from './chat.service';


function crearMockPrisma() {
  const mock: any = {
    chat_mensaje: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    chat_participante: {
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      upsert: jest.fn().mockResolvedValue({}),
    },
    chat_conversacion: {
      findUnique: jest.fn().mockResolvedValue({ tipo: 'directo' }),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
      delete: jest.fn().mockResolvedValue({}),
    },
    chat_adjunto: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    usuario: {
      findUnique: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
    },
  };
  mock.$transaction = jest.fn((cb: any) => cb(mock));
  return mock;
}

function crearMockGateway() {
  return {
    emitirCambioPermiso: jest.fn(),
    emitirConversacionOcultaParaEmpleado: jest.fn(),
    emitirGrupoEliminado: jest.fn(),
    emitirAgregadoAConversacion: jest.fn(),
  };
}

describe('ChatService', () => {
  let service: ChatService;
  let prisma: ReturnType<typeof crearMockPrisma>;
  let gateway: ReturnType<typeof crearMockGateway>;

  beforeEach(() => {
    prisma = crearMockPrisma();
    gateway = crearMockGateway();
    service = new ChatService(prisma as any, gateway as any);
  });

  describe('actualizarMensaje', () => {
    const mensajeBase = {
      id: 1n,
      id_conversacion: 10n,
      id_remitente: 5n,
    };

    it('lanza NotFoundException si el mensaje no existe', async () => {
      prisma.chat_mensaje.findUnique.mockResolvedValue(null);

      await expect(
        service.actualizarMensaje(1, { texto: 'hola' }, 5),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('lanza ForbiddenException si el usuario no es participante de la conversación', async () => {
      prisma.chat_mensaje.findUnique.mockResolvedValue(mensajeBase);
      prisma.chat_participante.findFirst.mockResolvedValue(null);

      await expect(
        service.actualizarMensaje(1, { texto: 'hola' }, 999),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('un participante que NO es el autor no puede editar el texto', async () => {
      prisma.chat_mensaje.findUnique.mockResolvedValue(mensajeBase);
      prisma.chat_participante.findFirst.mockResolvedValue({
        activo: true,
        id_empleado: 999n,
      });

      await expect(
        service.actualizarMensaje(1, { texto: 'edit ajeno' }, 999),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.chat_mensaje.update).not.toHaveBeenCalled();
    });

    it('el autor SÍ puede editar su propio mensaje', async () => {
      prisma.chat_mensaje.findUnique.mockResolvedValue(mensajeBase);
      prisma.chat_participante.findFirst.mockResolvedValue({
        activo: true,
        id_empleado: 5n,
      });
      prisma.chat_mensaje.update.mockResolvedValue({ id: 1n, texto: 'editado' });

      await service.actualizarMensaje(1, { texto: 'editado' }, 5);
      expect(prisma.chat_mensaje.update).toHaveBeenCalled();
    });

    it('un participante que no es el autor ni admin no puede fijar el mensaje', async () => {
      prisma.chat_mensaje.findUnique.mockResolvedValue(mensajeBase);
      prisma.chat_participante.findFirst.mockResolvedValue({
        activo: true,
        id_empleado: 999n,
      });
      prisma.usuario.findUnique.mockResolvedValue({
        usuario_detalle: { rol: { nombre: 'EMPLEADO' } },
      });

      await expect(
        service.actualizarMensaje(1, { fijado_en: '2026-01-01T00:00:00Z' }, 999),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('un ADMIN (no autor) SÍ puede fijar el mensaje de otra persona (moderación)', async () => {
      prisma.chat_mensaje.findUnique.mockResolvedValue(mensajeBase);
      prisma.chat_participante.findFirst.mockResolvedValue({
        activo: true,
        id_empleado: 999n,
      });
      prisma.usuario.findUnique.mockResolvedValue({
        usuario_detalle: { rol: { nombre: 'ADMIN' } },
      });
      prisma.chat_mensaje.update.mockResolvedValue({ id: 1n });

      await service.actualizarMensaje(1, { fijado_en: '2026-01-01T00:00:00Z' }, 999);
      expect(prisma.chat_mensaje.update).toHaveBeenCalled();
    });

    it('rechaza cualquier intento de anular (borrar) un mensaje', async () => {
      const pipe = new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      });

      await expect(
        pipe.transform(
          { id_mensaje: 1, datos: { anulado: true } },
          { type: 'body', metatype: ActualizarMensajePayloadDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('crearConversacion - restricción de grupos', () => {
    it('un EMPLEADO no puede crear un grupo', async () => {
      prisma.usuario.findUnique.mockResolvedValue({
        usuario_detalle: { rol: { nombre: 'EMPLEADO' } },
      });

      await expect(
        service.crearConversacion(
          { tipo: 'grupo' as any, participantes: [2, 3], nombre: 'Equipo' },
          1,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('un SUPERVISOR sí puede crear un grupo', async () => {
      prisma.usuario.findUnique.mockResolvedValue({
        usuario_detalle: { rol: { nombre: 'SUPERVISOR' } },
      });
      prisma.chat_conversacion.create = jest.fn().mockResolvedValue({
        id: 100n,
        tipo: 'grupo',
        nombre: 'Equipo',
        chat_participante: [],
      });
      (prisma as any).chat_conversacion.findMany = jest.fn().mockResolvedValue([]);

      const resultado = await service.crearConversacion(
        { tipo: 'grupo' as any, participantes: [2, 3], nombre: 'Equipo' },
        1,
      );

      expect(prisma.$transaction).toHaveBeenCalled();
      expect(resultado).toMatchObject({ nombre: 'Equipo' });
    });
  });

  describe('enviarMensaje - bloqueo de input hacia un admin', () => {
    const dto = { id_conversacion: 10, texto: 'hola' } as any;

    function mockParticipantesChat(participantes: any[]) {
      prisma.chat_participante.findFirst.mockResolvedValue({
        activo: true,
        id_empleado: 1n,
      });
      prisma.chat_participante.findMany.mockResolvedValue(participantes);
    }

    function mockCreacionMensajeOk() {
      prisma.chat_mensaje.create.mockResolvedValue({
        id: 1n,
        texto: 'hola',
        remitente: {},
        adjuntos: [],
      });
    }

    it('bloquea a un EMPLEADO sin permiso que le escribe a un ADMIN', async () => {
      mockParticipantesChat([
        { id_empleado: 1n, usuario: { usuario_detalle: { rol: { nombre: 'EMPLEADO' } } } },
        { id_empleado: 2n, usuario: { usuario_detalle: { rol: { nombre: 'ADMIN' } } } },
      ]);
      prisma.usuario.findUnique.mockResolvedValue({
        permiso_chat_admin: false,
        usuario_detalle: { rol: { nombre: 'EMPLEADO' } },
      });

      await expect(service.enviarMensaje(dto, 1)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.chat_mensaje.create).not.toHaveBeenCalled();
    });

    it('deja pasar a un EMPLEADO con permiso_chat_admin=true', async () => {
      mockParticipantesChat([
        { id_empleado: 1n, usuario: { usuario_detalle: { rol: { nombre: 'EMPLEADO' } } } },
        { id_empleado: 2n, usuario: { usuario_detalle: { rol: { nombre: 'ADMIN' } } } },
      ]);
      prisma.usuario.findUnique.mockResolvedValue({
        permiso_chat_admin: true,
        usuario_detalle: { rol: { nombre: 'EMPLEADO' } },
      });
      mockCreacionMensajeOk();

      await service.enviarMensaje(dto, 1);
      expect(prisma.chat_mensaje.create).toHaveBeenCalled();
    });

    it('el ADMIN nunca se bloquea a sí mismo al escribirle a un empleado', async () => {
      mockParticipantesChat([
        { id_empleado: 1n, usuario: { usuario_detalle: { rol: { nombre: 'ADMIN' } } } },
        { id_empleado: 2n, usuario: { usuario_detalle: { rol: { nombre: 'EMPLEADO' } } } },
      ]);
      mockCreacionMensajeOk();

      await service.enviarMensaje(dto, 1);
      expect(prisma.chat_mensaje.create).toHaveBeenCalled();
      expect(prisma.usuario.findUnique).not.toHaveBeenCalled();
    });

    it('en un GRUPO no bloquea a un EMPLEADO sin permiso aunque haya un ADMIN adentro', async () => {
      prisma.chat_conversacion.findUnique.mockResolvedValue({ tipo: 'grupo' });
      mockParticipantesChat([
        { id_empleado: 1n, usuario: { usuario_detalle: { rol: { nombre: 'EMPLEADO' } } } },
        { id_empleado: 2n, usuario: { usuario_detalle: { rol: { nombre: 'ADMIN' } } } },
      ]);
      mockCreacionMensajeOk();

      await service.enviarMensaje(dto, 1);
      expect(prisma.chat_mensaje.create).toHaveBeenCalled();
      expect(prisma.usuario.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('eliminarGrupoDefinitivamente - borrado real del grupo', () => {
    it('lanza NotFoundException si la conversación no existe', async () => {
      prisma.chat_conversacion.findUnique.mockResolvedValue(null);

      await expect(
        service.eliminarGrupoDefinitivamente(10, 1),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.chat_conversacion.delete).not.toHaveBeenCalled();
    });

    it('lanza BadRequestException si la conversación es un chat directo', async () => {
      prisma.chat_conversacion.findUnique.mockResolvedValue({ tipo: 'directo' });

      await expect(
        service.eliminarGrupoDefinitivamente(10, 1),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.chat_conversacion.delete).not.toHaveBeenCalled();
    });

    it('un miembro que no es el creador del grupo no puede eliminarlo', async () => {
      prisma.chat_conversacion.findUnique.mockResolvedValue({ tipo: 'grupo' });
      prisma.chat_participante.findFirst.mockResolvedValue({
        rol: 'miembro',
        activo: true,
      });

      await expect(
        service.eliminarGrupoDefinitivamente(10, 1),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.chat_conversacion.delete).not.toHaveBeenCalled();
    });

    it('un ADMIN promovido (no creador) NO puede eliminar el grupo', async () => {
      prisma.chat_conversacion.findUnique.mockResolvedValue({ tipo: 'grupo' });
      prisma.chat_participante.findFirst.mockResolvedValue({
        rol: 'admin',
        activo: true,
      });

      await expect(
        service.eliminarGrupoDefinitivamente(10, 1),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.chat_conversacion.delete).not.toHaveBeenCalled();
    });

    it('el CREADOR del grupo SÍ puede eliminarlo y se avisa a los participantes', async () => {
      prisma.chat_conversacion.findUnique.mockResolvedValue({ tipo: 'grupo' });
      prisma.chat_participante.findFirst.mockResolvedValue({
        rol: 'creador',
        activo: true,
      });
      prisma.chat_participante.findMany.mockResolvedValue([
        { id_empleado: 1n },
        { id_empleado: 2n },
      ]);
      prisma.chat_adjunto.findMany.mockResolvedValue([
        { url: '/uploads/chat/foto.png' },
      ]);

      await service.eliminarGrupoDefinitivamente(10, 1);

      expect(prisma.chat_conversacion.delete).toHaveBeenCalledWith({
        where: { id: 10n },
      });
      expect(gateway.emitirGrupoEliminado).toHaveBeenCalledWith(10, [1, 2]);
    });
  });

  describe('otorgarAdminGrupo - promover/degradar admin del grupo', () => {
    it('un ADMIN (no creador) no puede otorgar permisos de admin a otro', async () => {
      prisma.chat_participante.findFirst.mockResolvedValueOnce({
        rol: 'admin',
      });

      await expect(
        service.otorgarAdminGrupo(10, 2, 1, true),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.chat_participante.updateMany).not.toHaveBeenCalled();
    });

    it('el creador SÍ puede otorgar admin a un miembro', async () => {
      prisma.chat_participante.findFirst
        .mockResolvedValueOnce({ rol: 'creador' })
        .mockResolvedValueOnce({ rol: 'miembro', activo: true });

      await service.otorgarAdminGrupo(10, 2, 1, true);

      expect(prisma.chat_participante.updateMany).toHaveBeenCalledWith({
        where: { id_conversacion: 10n, id_empleado: 2n },
        data: { rol: 'admin' },
      });
    });

    it('el creador puede quitarle el admin a alguien (vuelve a miembro)', async () => {
      prisma.chat_participante.findFirst
        .mockResolvedValueOnce({ rol: 'creador' })
        .mockResolvedValueOnce({ rol: 'admin', activo: true });

      await service.otorgarAdminGrupo(10, 2, 1, false);

      expect(prisma.chat_participante.updateMany).toHaveBeenCalledWith({
        where: { id_conversacion: 10n, id_empleado: 2n },
        data: { rol: 'miembro' },
      });
    });

    it('no se le puede tocar el rol al creador mismo', async () => {
      prisma.chat_participante.findFirst
        .mockResolvedValueOnce({ rol: 'creador' })
        .mockResolvedValueOnce({ rol: 'creador', activo: true });

      await expect(
        service.otorgarAdminGrupo(10, 1, 1, false),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.chat_participante.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('expulsarMiembroGrupo - protección del creador', () => {
    it('un admin promovido no puede expulsar al creador del grupo', async () => {
      prisma.chat_participante.findFirst
        .mockResolvedValueOnce({ rol: 'admin' })
        .mockResolvedValueOnce({ rol: 'creador' });

      await expect(
        service.expulsarMiembroGrupo(10, 1, 2),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.chat_participante.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('agregarMiembrosGrupo - reactiva en vez de omitir duplicados', () => {
    it('usa upsert (no createMany) para reactivar a alguien que ya había salido o fue expulsado', async () => {
      prisma.chat_participante.findFirst.mockResolvedValue({ rol: 'creador' });

      await service.agregarMiembrosGrupo(
        10,
        { participantes: [5, 6] } as any,
        1,
      );

      expect(prisma.chat_participante.upsert).toHaveBeenCalledTimes(2);
      expect(prisma.chat_participante.upsert).toHaveBeenCalledWith({
        where: {
          id_conversacion_id_empleado: { id_conversacion: 10n, id_empleado: 5n },
        },
        update: {
          activo: true,
          eliminado_para_mi: false,
          fecha_eliminacion: null,
        },
        create: { id_conversacion: 10n, id_empleado: 5n, rol: 'miembro' },
      });
    });
  });
});
