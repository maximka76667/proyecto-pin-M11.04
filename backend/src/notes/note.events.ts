// Evento de las notas, con el mismo patrón Observer que las tareas, los gastos y los miembros:
// NotesService lo emite y NotificationsListener crea los avisos. NotesService no sabe que existe

// Alguien escribe una nota con «@Nombre» de uno o más compañeros de la casa
export const NOTA_CON_MENCIONES = 'nota.con-menciones';
export class NotaConMenciones {
  constructor(
    readonly nota: {
      id: string;
      apartment_id: string;
      autor_id: string;
      autor_nombre: string;
      contenido: string;
      mencionados: string[];
    },
  ) {}
}
