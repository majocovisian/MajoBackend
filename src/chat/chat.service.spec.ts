import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ChatService } from './chat.service';

// Unit tests con Prisma completamente mockeado (sin DB real). Cubren los
// tres puntos de autorización más sensibles del módulo de chat, que hasta
// hace poco no tenían ningún test:
//  1) actualizarMensaje - quién puede editar/anular/fijar un mensaje.
//  2) crearConversacion - quién puede crear un grupo.
//  3) enviarMensaje - el bloqueo de input hacia un admin sin permiso.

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
    },
    chat_conversacion: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
    },
    chat_adjunto: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    usuario: {
      findUnique: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
    },
  };
  // El callback de $transaction recibe un TransactionClient con la misma
  // forma que el cliente normal - acá el mock se pasa a sí mismo.
  mock.$transaction = jest.fn((cb: any) => cb(mock));
  return mock;
}

function crearMockGateway() {
  return {
    emitirCambioPermiso: jest.fn(),
    emitirConversacionOcultaParaEmpleado: jest.fn(),
  };
}

describe('ChatService', () => {
  let service: ChatService;
  let prisma: ReturnType<typeof crearMockPrisma>;

  beforeEach(() => {
    prisma = crearMockPrisma();
    service = new ChatService(prisma as any, crearMockGateway() as any);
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

    it('un participante que no es el autor ni admin no puede anular (borrar) el mensaje', async () => {
      prisma.chat_mensaje.findUnique.mockResolvedValue(mensajeBase);
      prisma.chat_participante.findFirst.mockResolvedValue({
        activo: true,
        id_empleado: 999n,
      });
      prisma.usuario.findUnique.mockResolvedValue({
        usuario_detalle: { rol: { nombre: 'EMPLEADO' } },
      });

      await expect(
        service.actualizarMensaje(1, { anulado: true }, 999),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('un ADMIN (no autor) SÍ puede anular el mensaje de otra persona (moderación)', async () => {
      prisma.chat_mensaje.findUnique.mockResolvedValue(mensajeBase);
      prisma.chat_participante.findFirst.mockResolvedValue({
        activo: true,
        id_empleado: 999n,
      });
      prisma.usuario.findUnique.mockResolvedValue({
        usuario_detalle: { rol: { nombre: 'ADMIN' } },
      });
      prisma.chat_mensaje.update.mockResolvedValue({ id: 1n, anulado: true });

      await service.actualizarMensaje(1, { anulado: true }, 999);
      expect(prisma.chat_mensaje.update).toHaveBeenCalled();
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
      // Único "admin" en el chat es el propio remitente -> hayAdminEnChat
      // (que excluye al remitente) da false, así que ni siquiera se
      // consulta el permiso.
      mockParticipantesChat([
        { id_empleado: 1n, usuario: { usuario_detalle: { rol: { nombre: 'ADMIN' } } } },
        { id_empleado: 2n, usuario: { usuario_detalle: { rol: { nombre: 'EMPLEADO' } } } },
      ]);
      mockCreacionMensajeOk();

      await service.enviarMensaje(dto, 1);
      expect(prisma.chat_mensaje.create).toHaveBeenCalled();
      expect(prisma.usuario.findUnique).not.toHaveBeenCalled();
    });
  });
});
