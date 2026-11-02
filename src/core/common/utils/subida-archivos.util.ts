import { diskStorage } from 'multer';
import { mkdirSync } from 'fs';

export function almacenamientoEn(carpeta: string, separador = '-') {
  return diskStorage({
    destination: (_req, _file, cb) => {
      mkdirSync(carpeta, { recursive: true });
      cb(null, carpeta);
    },
    filename: (_req, file, cb) =>
      cb(
        null,
        `${Date.now()}${separador}${file.originalname.replace(/[^a-zA-Z0-9.\-]/g, '_')}`,
      ),
  });
}
