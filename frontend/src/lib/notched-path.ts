// Contorno de la tarjeta con muesca de «Estado JOM». Sin dependencias de React Native, para
// poder probarlo y dibujarlo fuera de la app.

export const CARD_RADIUS = 28;
// Separación entre el botón y el contorno de la tarjeta (solo por arriba y por la izquierda:
// por abajo y por la derecha el botón queda al ras del borde de la tarjeta)
export const NOTCH_GAP = 8;
export const STROKE = 1.5;

// Tramo del recorrido (0 = botón en reposo, 1 = al final) en el que la parte de abajo de la
// tarjeta se va aplanando hasta fundirse con el cuerpo: antes de MERGE_START tiene su forma
// normal y desde MERGE_END ya es plana, así no queda un trozo suelto cuando el botón llega al
// final
const MERGE_START = 0.8;
const MERGE_END = 0.93;
// Por debajo de este ancho la parte de abajo ya no existe: solo queda el rectángulo de arriba
const MIN_LOWER_WIDTH = 4;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (t: number) => t * t * (3 - 2 * t);
const n = (value: number) => Number(value.toFixed(2));

// Ancho de la parte de abajo de la tarjeta, a la izquierda de la muesca. `slide` es lo que se
// ha desplazado el botón hacia la izquierda. Puede salir negativo con el botón al final
export function lowerWidthAt(width: number, buttonWidth: number, slide: number) {
  return width - buttonWidth - NOTCH_GAP - slide;
}

// La muesca crece con el botón: la parte de abajo se estrecha y se aplana, y con el botón al
// final del recorrido queda solo el rectángulo de arriba, encima de la estela
export function notchedPath(
  width: number,
  height: number,
  buttonWidth: number,
  buttonHeight: number,
  slide: number,
  radius: number = CARD_RADIUS,
): string {
  const inset = STROKE / 2;
  const left = inset;
  const right = width - inset;
  const top = inset;
  const bottom = height - inset;
  const notchTop = height - buttonHeight - NOTCH_GAP;
  const notchRadius = (bottom - notchTop) / 2;
  const lower = lowerWidthAt(width, buttonWidth, slide);
  // Radio de las esquinas de fuera de la tarjeta (las de la muesca no cambian)
  const R = radius;

  // Lo común a las dos formas: de arriba a la izquierda, por el borde derecho, hasta la esquina
  // de arriba de la muesca
  const head = [
    `M ${n(left + R)} ${n(top)}`,
    `H ${n(right - R)}`,
    `A ${R} ${R} 0 0 1 ${n(right)} ${n(top + R)}`,
    `V ${n(notchTop - notchRadius)}`,
    `A ${n(notchRadius)} ${n(notchRadius)} 0 0 1 ${n(right - notchRadius)} ${n(notchTop)}`,
  ];
  const tail = [`V ${n(top + R)}`, `A ${R} ${R} 0 0 1 ${n(left + R)} ${n(top)}`, 'Z'];

  if (lower < MIN_LOWER_WIDTH) {
    // Solo el rectángulo de arriba. Su esquina de abajo a la izquierda se redondea en los
    // últimos píxeles del recorrido, para no dar un salto
    const corner =
      notchRadius * clamp01((MIN_LOWER_WIDTH - lower) / (MIN_LOWER_WIDTH + NOTCH_GAP));
    return [
      ...head,
      corner > 0.01
        ? `H ${n(left + corner)} A ${n(corner)} ${n(corner)} 0 0 1 ${n(left)} ${n(notchTop - corner)}`
        : `H ${n(left)}`,
      ...tail,
    ].join(' ');
  }

  // La parte de abajo, cada vez más plana según se estrecha
  const travel = width - buttonWidth;
  const progress = travel > 0 ? slide / travel : 1;
  const flat = 1 - smooth(clamp01((progress - MERGE_START) / (MERGE_END - MERGE_START)));
  const bottomY = notchTop + flat * (bottom - notchTop);
  const curveY = flat * notchRadius;
  const curveX = Math.min(notchRadius, (lower - left) / 2);
  const corner = Math.max(0, Math.min(R, lower - curveX - left));

  return [
    ...head,
    `H ${n(lower + curveX)}`,
    `A ${n(curveX)} ${n(curveY)} 0 0 0 ${n(lower)} ${n(notchTop + curveY)}`,
    `A ${n(curveX)} ${n(curveY)} 0 0 1 ${n(lower - curveX)} ${n(bottomY)}`,
    `H ${n(left + corner)}`,
    `A ${n(corner)} ${n(corner)} 0 0 1 ${n(left)} ${n(bottomY - corner)}`,
    ...tail,
  ].join(' ');
}
