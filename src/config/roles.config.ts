// src/config/roles.config.ts

/**
 * Roles que tienen permisos de supervisión/gestión de equipos
 * ⚠️ Deben coincidir EXACTAMENTE con los nombres en la tabla 'rol' de la BD
 */
export const ROLES_SUPERVISORES = ['supervisor', 'administrador'];

/**
 * Roles que pueden ser miembros de equipos
 * (Todos menos los supervisores)
 */
export const ROLES_MIEMBROS = ['empleado', 'practicante', 'analista'];
// Ajusta según tus roles reales en la BD
