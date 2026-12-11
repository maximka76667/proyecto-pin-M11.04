// Nombre de la casa que se acaba de abandonar (UT1017), para el aviso «Has abandonado …» de
// /household. Va en memoria y no en la URL: antes, un enlace /household?left=<texto> enseñaba
// dentro de la app cualquier texto que alguien escribiera en él. Se lee una sola vez
let lastLeft: string | null = null;

export function rememberLeftHousehold(name: string) {
  lastLeft = name;
}

export function takeLeftHousehold(): string | null {
  const name = lastLeft;
  lastLeft = null;
  return name;
}
