import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

@WebSocketGateway({
  cors: { origin: '*' }, // ✅ Abierto y estable, igual que tareas
})
export class ComisionGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  handleConnection(client: Socket) {
    console.log(`[WS Comisiones] Cliente conectado: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    console.log(`[WS Comisiones] Cliente desconectado: ${client.id}`);
  }

  // Estos nombres deben coincidir EXACTAMENTE con lo que escucha el frontend
  notificarVentaCreada(venta: any) {
    this.server.emit('comision:creada', venta);
  }

  notificarVentaActualizada(venta: any) {
    this.server.emit('comision:actualizada', venta);
  }

  notificarVentaEliminada(venta: any) {
    this.server.emit('comision:eliminada', venta);
  }
}
