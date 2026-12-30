import { AsyncLocalStorage } from 'node:async_hooks';
import type { NextFunction, Request, Response } from 'express';

const almacen = new AsyncLocalStorage<string>();

export function recordarIp(req: Request, _res: Response, next: NextFunction) {
  almacen.run((req.ip ?? '').replace(/^::ffff:/, ''), next);
}

export const ipActual = () => almacen.getStore() || null;
