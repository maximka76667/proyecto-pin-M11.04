import { DAY_MINUTES } from './busy-time';
import { DAYS } from './dto/replace-availability.dto';

// Las franjas guardadas son las LIBRES y quien no tiene ninguna está ocupado siempre, así que
// una persona nueva empezaría sin poder recibir ninguna tarea. Se crea con la semana entera
// libre y luego la ajusta. Se usa como escritura anidada al crear el usuario
// (`availability_free_slots: { create: defaultFreeWeek() }`): va en la misma transacción, de
// modo que si falla no queda un usuario sin disponibilidad
export function defaultFreeWeek() {
  return DAYS.map((day_of_week) => ({
    day_of_week,
    start_minute: 0,
    end_minute: DAY_MINUTES,
  }));
}
