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

// Céntimos a importe con dos decimales, como se guarda en las columnas Decimal(12, 2)
export const centsToAmount = (cents: number) => (cents / 100).toFixed(2);

// Reparte un gasto entre las personas que lo comparten (puede incluir al que paga).
// El reparto es exacto: lo que deben los demás más la parte del pagador suman siempre
// `totalCents`. Los céntimos sobrantes van de uno en uno por orden de id, empezando en la
// posición `offset`, así el resultado es el mismo en el servidor y en la vista previa de la app.
// Un ticket reparte producto a producto: pasa en `offset` los céntimos sobrantes que ya lleva
// repartidos, para que no caigan siempre del mismo lado y se acumulen (H17).
// Sin participantes, el gasto queda entero a cuenta del que paga y no genera deuda.
export function splitExpense(
  totalCents: number,
  payerId: string,
  participantIds: string[],
  offset = 0,
): ExpenseSplit {
  const people = [...new Set(participantIds)].sort();
  const debts = new Map<string, number>();

  if (people.length === 0) {
    return { debts, payerCents: totalCents, payerParticipates: true };
  }

  const baseCents = Math.floor(totalCents / people.length);
  const remainder = totalCents % people.length;
  let payerCents = 0;
  people.forEach((id, index) => {
    // Posición contando desde `offset`: las `remainder` primeras se llevan un céntimo más
    const position = (((index - offset) % people.length) + people.length) % people.length;
    const cents = baseCents + (position < remainder ? 1 : 0);
    if (id === payerId) {
      payerCents += cents;
    } else if (cents > 0) {
      // Con unos pocos céntimos entre muchos, a alguien le tocan 0: no se le crea una deuda (ni
      // un «Aviso de cobro») de 0,00 €
      debts.set(id, cents);
    }
  });

  return { debts, payerCents, payerParticipates: people.includes(payerId) };
}
