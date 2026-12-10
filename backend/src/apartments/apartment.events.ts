// Eventos de los miembros de una casa (M10), con el mismo patrón Observer que las tareas y los
// gastos: ApartmentsService y ApartmentMembershipService los emiten y NotificationsListener crea
// los avisos para el resto de la casa. Los servicios que emiten no saben que existe

export type MiembroAviso = {
  apartment_id: string;
  user_id: string;
  user_name: string;
};

// Alguien entra en la casa con el código de invitación
export const MIEMBRO_UNIDO = 'miembro.unido';
export class MiembroUnido {
  constructor(readonly miembro: MiembroAviso) {}
}

// Alguien sale de la casa, por su cuenta o porque el administrador le ha sacado (expulsado)
export const MIEMBRO_SALIDO = 'miembro.salido';
export class MiembroSalido {
  constructor(readonly miembro: MiembroAviso & { expulsado: boolean }) {}
}
