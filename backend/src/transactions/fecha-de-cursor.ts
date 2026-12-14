// Fecha de un cursor de página (`before`): tiene que ser una fecha y estar en el rango que acepta
// Postgres. Date.parse acepta años como 275760 o -000001, y con ellos la consulta daba un 500
export function fechaDeCursor(valor: unknown): boolean {
  if (typeof valor !== 'string') return false;
  const fecha = new Date(valor);
  const año = fecha.getUTCFullYear();
  return !Number.isNaN(fecha.getTime()) && año >= 1970 && año <= 9999;
}
