// La zona horaria de la casa: la misma variable CALENDAR_TIME_ZONE (por defecto Europe/Madrid) que
// ya usan el calendario y los recordatorios. La app manda la fecha de los gastos con el día del
// móvil, pero el backend corre en UTC: entre las 00:00 y las 02:00 en España su «hoy» todavía era
// ayer y se rechazaba la fecha de hoy (F11), y los puntos ganados esa noche del día 1 contaban para
// el mes anterior (F5). Con la hora peninsular, Canarias (una hora menos) nunca tiene un «hoy» por
// delante del de aquí, así que tampoco se le rechaza nada
export function zonaHorariaDeLaCasa() {
  return process.env.CALENDAR_TIME_ZONE ?? 'Europe/Madrid';
}

// Se lee en cada llamada (y no al cargar el módulo) por si la variable llega después, con el .env
const formatos = new Map<string, Intl.DateTimeFormat>();
function formatoDe(timeZone: string) {
  let formato = formatos.get(timeZone);
  if (!formato) {
    formato = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    formatos.set(timeZone, formato);
  }
  return formato;
}

// "AAAA-MM-DD" del instante dado en la zona horaria de la casa
export function fechaEnCasa(date: Date = new Date()): string {
  const partes = Object.fromEntries(
    formatoDe(zonaHorariaDeLaCasa())
      .formatToParts(date)
      .map((parte) => [parte.type, parte.value]),
  );
  return `${partes.year}-${partes.month}-${partes.day}`;
}
