import { open } from 'fs/promises';

interface Firma {
  bytes: number[];
  /** offset en bytes donde empieza la firma (0 por defecto) */
  offset?: number;
}

// Magic numbers de los formatos que el chat acepta como adjunto. Sirve
// para detectar un archivo cuyo contenido NO coincide con la extensión que
// dice tener (ej. un .html o .js renombrado a .jpg para que pase el filtro
// de extensión y termine sirviéndose como archivo estático). Los formatos
// sin firma binaria confiable (txt, csv, m4a, aac, wma) no se listan acá y
// simplemente no se validan por contenido - siguen protegidos solo por la
// whitelist de extensiones del controller.
const FIRMAS: Record<string, Firma[]> = {
  jpg: [{ bytes: [0xff, 0xd8, 0xff] }],
  jpeg: [{ bytes: [0xff, 0xd8, 0xff] }],
  jfif: [{ bytes: [0xff, 0xd8, 0xff] }],
  png: [{ bytes: [0x89, 0x50, 0x4e, 0x47] }],
  gif: [{ bytes: [0x47, 0x49, 0x46, 0x38] }],
  bmp: [{ bytes: [0x42, 0x4d] }],
  ico: [{ bytes: [0x00, 0x00, 0x01, 0x00] }],
  tiff: [
    { bytes: [0x49, 0x49, 0x2a, 0x00] },
    { bytes: [0x4d, 0x4d, 0x00, 0x2a] },
  ],
  webp: [{ bytes: [0x57, 0x45, 0x42, 0x50], offset: 8 }], // "WEBP" tras el header RIFF....
  pdf: [{ bytes: [0x25, 0x50, 0x44, 0x46] }],
  zip: [{ bytes: [0x50, 0x4b, 0x03, 0x04] }],
  docx: [{ bytes: [0x50, 0x4b, 0x03, 0x04] }],
  xlsx: [{ bytes: [0x50, 0x4b, 0x03, 0x04] }],
  pptx: [{ bytes: [0x50, 0x4b, 0x03, 0x04] }],
  rar: [{ bytes: [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07] }],
  mp3: [
    { bytes: [0x49, 0x44, 0x33] }, // ID3
    { bytes: [0xff, 0xfb] },
    { bytes: [0xff, 0xf3] },
    { bytes: [0xff, 0xf2] },
  ],
  wav: [{ bytes: [0x57, 0x41, 0x56, 0x45], offset: 8 }], // "WAVE" tras el header RIFF....
  ogg: [{ bytes: [0x4f, 0x67, 0x67, 0x53] }],
  flac: [{ bytes: [0x66, 0x4c, 0x61, 0x43] }],
  webm: [{ bytes: [0x1a, 0x45, 0xdf, 0xa3] }],
  doc: [{ bytes: [0xd0, 0xcf, 0x11, 0xe0] }],
  xls: [{ bytes: [0xd0, 0xcf, 0x11, 0xe0] }],
  ppt: [{ bytes: [0xd0, 0xcf, 0x11, 0xe0] }],
};

export async function firmaValida(
  rutaArchivo: string,
  extension: string,
): Promise<boolean> {
  const ext = extension.toLowerCase().replace(/^\./, '');
  const firmas = FIRMAS[ext];
  if (!firmas) return true; // sin firma conocida - no bloqueamos

  const handle = await open(rutaArchivo, 'r');
  try {
    const buffer = Buffer.alloc(16);
    await handle.read(buffer, 0, 16, 0);
    return firmas.some((firma) => {
      const offset = firma.offset ?? 0;
      return firma.bytes.every((byte, i) => buffer[offset + i] === byte);
    });
  } finally {
    await handle.close();
  }
}
