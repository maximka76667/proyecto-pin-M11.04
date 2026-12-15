// Este archivo tiene una copia idéntica en frontend/src/lib/expense-split.ts: la vista previa de la
// app debe cobrar exactamente lo que crea el servidor. Si cambias uno, copia el cambio al otro
// (expense-split.sync.spec.ts falla si difieren). Cuando haya workspace, será un solo paquete.
export interface ExpenseSplit {
  // Lo que debe cada persona al que paga, en céntimos. El que paga nunca aparece aquí
  debts: Map<string, number>;
  // La parte del propio pagador, en céntimos. No genera ninguna transacción
  payerCents: number;
  // Si el pagador reparte el gasto. Se guarda en Expense.payer_participates
  payerParticipates: boolean;
}

// Un producto de un ticket: su importe en céntimos y quién lo comparte (puede incluir al que paga)
export interface ReceiptLine {
  cents: number;
  participantIds: string[];
}

// Céntimos a importe con dos decimales, como se guarda en las columnas Decimal(12, 2)
export const centsToAmount = (cents: number) => (cents / 100).toFixed(2);

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

// Pasa la parte de cada persona (en el orden de `people`) a deudas y parte del pagador
function toSplit(people: string[], payerId: string, parts: number[]): ExpenseSplit {
  const debts = new Map<string, number>();
  let payerCents = 0;
  people.forEach((id, index) => {
    if (id === payerId) {
      payerCents += parts[index];
    } else if (parts[index] > 0) {
      // Con unos pocos céntimos entre muchos, a alguien le tocan 0: no se le crea una deuda (ni
      // un «Aviso de cobro») de 0,00 €
      debts.set(id, parts[index]);
    }
  });
  return { debts, payerCents, payerParticipates: people.includes(payerId) };
}

// Reparte un gasto entre las personas que lo comparten (puede incluir al que paga).
// El reparto es exacto: lo que deben los demás más la parte del pagador suman siempre
// `totalCents`. Los céntimos sobrantes van de uno en uno por orden de id, así el resultado es el
// mismo en el servidor y en la vista previa de la app.
// Sin participantes, el gasto queda entero a cuenta del que paga y no genera deuda.
export function splitExpense(
  totalCents: number,
  payerId: string,
  participantIds: string[],
): ExpenseSplit {
  const people = [...new Set(participantIds)].sort();
  if (people.length === 0) {
    return { debts: new Map(), payerCents: totalCents, payerParticipates: true };
  }

  const baseCents = Math.floor(totalCents / people.length);
  const remainder = totalCents % people.length;
  return toSplit(
    people,
    payerId,
    people.map((_, index) => baseCents + (index < remainder ? 1 : 0)),
  );
}

// Reparte un ticket: cada producto es su propio gasto y suma exacto, como en splitExpense, pero
// los céntimos sobrantes de cada producto van a quien menos lleva respecto a lo que le toca en
// todo el ticket. Así nadie acaba pagando más de un céntimo de más o de menos sobre su parte
// justa, aunque cada producto lo compartan personas distintas. Devuelve un reparto por producto,
// en el mismo orden.
export function splitReceipt(lines: ReceiptLine[], payerId: string): ExpenseSplit[] {
  const groups = lines.map(({ participantIds }) => [...new Set(participantIds)].sort());
  // Las cuentas van en 1/scale de céntimo para trabajar solo con enteros: scale es el mínimo
  // común múltiplo de los tamaños de grupo, así la parte justa de cada sobrante es exacta
  const scale = groups.reduce(
    (acc, { length }) => (length > 0 ? (acc / gcd(acc, length)) * length : acc),
    1,
  );
  // Céntimos sobrantes que lleva cada persona menos los que le tocaban, en 1/scale de céntimo
  const drift = new Map<string, number>();

  return lines.map(({ cents }, line) => {
    const people = groups[line];
    if (people.length === 0) {
      return { debts: new Map(), payerCents: cents, payerParticipates: true };
    }

    const baseCents = Math.floor(cents / people.length);
    const remainder = cents % people.length;
    for (const id of people) {
      drift.set(id, (drift.get(id) ?? 0) - (remainder * scale) / people.length);
    }
    // Los sobrantes, a quien menos lleva; si empatan, por orden de id (sort es estable)
    const extra = new Set(
      [...people].sort((a, b) => (drift.get(a) ?? 0) - (drift.get(b) ?? 0)).slice(0, remainder),
    );
    for (const id of extra) drift.set(id, (drift.get(id) ?? 0) + scale);

    return toSplit(
      people,
      payerId,
      people.map((id) => baseCents + (extra.has(id) ? 1 : 0)),
    );
  });
}
