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

export function toBigInt(valor: number | string): bigint {
  return BigInt(Number(valor));
}
