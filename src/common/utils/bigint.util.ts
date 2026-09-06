/**
 * Convierte recursivamente cualquier BigInt dentro de un objeto/array a Number,
 * para que pueda serializarse de forma segura por JSON.stringify (REST) o
 * por el parser de Socket.IO (WebSocket), sin que los IDs cambien de tipo
 * (número -> string) entre lo que carga el frontend por REST y lo que
 * recibe luego por el socket.
 *
 * Úsalo justo antes de devolver datos desde el service, o justo antes de
 * emitir por el gateway.
 */
export function serializarBigInt<T>(valor: T): T {
  if (valor === null || valor === undefined) {
    return valor;
  }

  if (typeof valor === 'bigint') {
    return Number(valor) as unknown as T;
  }

  if (valor instanceof Date) {
    return valor;
  }

  if (Array.isArray(valor)) {
    return valor.map((item) => serializarBigInt(item)) as unknown as T;
  }

  if (typeof valor === 'object') {
    const resultado: Record<string, any> = {};
    for (const [key, val] of Object.entries(valor as Record<string, any>)) {
      resultado[key] = serializarBigInt(val);
    }
    return resultado as T;
  }

  return valor;
}
