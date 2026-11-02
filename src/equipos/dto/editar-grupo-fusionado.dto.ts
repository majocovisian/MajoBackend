export type EditarGrupoFusionadoData = {
  nombre?: string;
  agregarEquipos?: { equipoId: string; supervisorId: string }[];
  quitarEquipos?: string[];
};
