export function nombreUsuario(u: {
  usuario: string;
  usuario_detalle: { nombres: string; apellidos: string } | null;
}) {
  return u.usuario_detalle
    ? `${u.usuario_detalle.nombres} ${u.usuario_detalle.apellidos}`
        .replace(/\s+/g, ' ')
        .trim()
    : u.usuario;
}
