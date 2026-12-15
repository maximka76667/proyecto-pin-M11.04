import { ReceiptLine, splitExpense, splitReceipt } from './expense-split';

// Por orden de id: ANA < BRUNO < PAGADOR
const PAGADOR = 'user-pagador';
const ANA = 'user-ana';
const BRUNO = 'user-bruno';

const deudas = (split: ReturnType<typeof splitExpense>) =>
  Object.fromEntries(split.debts);

describe('splitExpense', () => {
  it('reparte a partes iguales cuando es exacto', () => {
    const split = splitExpense(900, PAGADOR, [PAGADOR, ANA, BRUNO]);

    expect(deudas(split)).toEqual({ [ANA]: 300, [BRUNO]: 300 });
    expect(split.payerCents).toBe(300);
    expect(split.payerParticipates).toBe(true);
  });

  it('da los céntimos sobrantes a las primeras personas por orden de id', () => {
    // 10,00 entre 3 = 3,33 y sobra 1 céntimo: se lo lleva Ana, la primera por id
    const split = splitExpense(1000, PAGADOR, [PAGADOR, BRUNO, ANA]);

    expect(deudas(split)).toEqual({ [ANA]: 334, [BRUNO]: 333 });
    expect(split.payerCents).toBe(333);
  });

  it('el resultado no depende del orden en que vienen los participantes', () => {
    const a = splitExpense(1001, PAGADOR, [PAGADOR, ANA, BRUNO]);
    const b = splitExpense(1001, PAGADOR, [BRUNO, PAGADOR, ANA]);

    expect(deudas(a)).toEqual(deudas(b));
    expect(a.payerCents).toBe(b.payerCents);
  });

  it('si el pagador es de los primeros por id, los céntimos sobrantes son suyos', () => {
    // 'a-pagador' < 'user-ana': el pagador es el primero y se queda el céntimo
    const split = splitExpense(1000, 'a-pagador', ['a-pagador', ANA, BRUNO]);

    expect(split.payerCents).toBe(334);
    expect(deudas(split)).toEqual({ [ANA]: 333, [BRUNO]: 333 });
  });

  it('si el pagador no reparte, los demás se reparten todo el importe', () => {
    const split = splitExpense(1000, PAGADOR, [ANA, BRUNO]);

    expect(deudas(split)).toEqual({ [ANA]: 500, [BRUNO]: 500 });
    expect(split.payerCents).toBe(0);
    expect(split.payerParticipates).toBe(false);
  });

  it('un producto entero para una persona se lo debe ella', () => {
    const split = splitExpense(400, PAGADOR, [BRUNO]);

    expect(deudas(split)).toEqual({ [BRUNO]: 400 });
    expect(split.payerParticipates).toBe(false);
  });

  it('sin participantes queda a cuenta del pagador y no genera deuda', () => {
    const split = splitExpense(500, PAGADOR, []);

    expect(split.debts.size).toBe(0);
    expect(split.payerCents).toBe(500);
    expect(split.payerParticipates).toBe(true);
  });

  it('el pagador solo no genera deuda', () => {
    const split = splitExpense(500, PAGADOR, [PAGADOR]);

    expect(split.debts.size).toBe(0);
    expect(split.payerCents).toBe(500);
  });

  it('ignora participantes repetidos', () => {
    const split = splitExpense(600, PAGADOR, [ANA, ANA, PAGADOR, PAGADOR]);

    expect(deudas(split)).toEqual({ [ANA]: 300 });
    expect(split.payerCents).toBe(300);
  });

  it('las deudas y la parte del pagador suman siempre el importe exacto', () => {
    const ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7'];
    for (let total = 1; total <= 2000; total += 7) {
      for (let n = 1; n <= ids.length; n++) {
        const split = splitExpense(total, 'p3', ids.slice(0, n));
        const deudaTotal = [...split.debts.values()].reduce((a, b) => a + b, 0);

        expect(deudaTotal + split.payerCents).toBe(total);
      }
    }
  });

  it('una persona nunca paga más de un céntimo de diferencia respecto a otra', () => {
    const ids = ['p1', 'p2', 'p3', 'p4'];
    const split = splitExpense(1003, 'p9', ids);
    const partes = [...split.debts.values()];

    expect(Math.max(...partes) - Math.min(...partes)).toBeLessThanOrEqual(1);
  });
});

describe('splitReceipt', () => {
  const CARLA = 'user-carla';
  const DANI = 'user-dani';
  const CASA = [ANA, BRUNO, CARLA, DANI, PAGADOR];

  // Lo que paga cada persona en todo el ticket, el pagador incluido
  const totales = (lineas: ReceiptLine[]) => {
    const total = new Map<string, number>();
    splitReceipt(lineas, PAGADOR).forEach((split, i) => {
      for (const [id, centimos] of split.debts) {
        total.set(id, (total.get(id) ?? 0) + centimos);
      }
      if (split.payerParticipates && lineas[i].participantIds.length > 0) {
        total.set(PAGADOR, (total.get(PAGADOR) ?? 0) + split.payerCents);
      }
    });
    return total;
  };

  // Lo que le toca de verdad a cada persona, con decimales de céntimo
  const partesJustas = (lineas: ReceiptLine[]) => {
    const parte = new Map<string, number>();
    for (const { cents, participantIds } of lineas) {
      const ids = [...new Set(participantIds)];
      for (const id of ids)
        parte.set(id, (parte.get(id) ?? 0) + cents / ids.length);
    }
    return parte;
  };

  it('si a todos les toca lo mismo, todos pagan lo mismo aunque cada producto lo compartan personas distintas', () => {
    // 5 productos de 1,02 € entre 5 personas: cada uno lo comparten 4 y se queda fuera una
    // distinta. A cada persona le tocan 4 × 1,02 / 4 = 1,02 € justos. Antes, los céntimos
    // sobrantes rotaban sin mirar quién llevaba más y salía 1,01 / 1,02 / 1,02 / 1,02 / 1,03
    const lineas = CASA.map((fuera) => ({
      cents: 102,
      participantIds: CASA.filter((id) => id !== fuera),
    }));

    expect(Object.fromEntries(totales(lineas))).toEqual(
      Object.fromEntries(CASA.map((id) => [id, 102])),
    );
  });

  it('cada producto suma su importe exacto y nadie paga más de un céntimo de diferencia en él', () => {
    const lineas = [
      { cents: 1000, participantIds: [PAGADOR, ANA, BRUNO] },
      { cents: 7, participantIds: [ANA, BRUNO, CARLA, DANI] },
      { cents: 455, participantIds: [BRUNO, DANI] },
    ];

    splitReceipt(lineas, PAGADOR).forEach((split, i) => {
      const partes = [...split.debts.values()];
      if (split.payerParticipates) partes.push(split.payerCents);

      expect(partes.reduce((a, b) => a + b, 0)).toBe(lineas[i].cents);
      expect(Math.max(...partes) - Math.min(...partes)).toBeLessThanOrEqual(1);
    });
  });

  it('en cualquier ticket, nadie se aleja más de un céntimo de lo que le toca', () => {
    // Tickets de prueba siempre iguales (generador con semilla fija): de 1 a 12 productos,
    // de 2 a 5 personas y cada producto con un grupo distinto
    let semilla = 7;
    const azar = () => {
      semilla = (semilla * 1103515245 + 12345) % 2147483648;
      return semilla / 2147483648;
    };

    for (let ticket = 0; ticket < 3000; ticket++) {
      const casa = CASA.slice(0, 2 + Math.floor(azar() * 4));
      const lineas = Array.from(
        { length: 1 + Math.floor(azar() * 12) },
        () => ({
          cents: 1 + Math.floor(azar() * 999),
          participantIds: casa.filter(() => azar() < 0.7),
        }),
      );

      const pagado = totales(lineas);
      for (const [id, justo] of partesJustas(lineas)) {
        expect(Math.abs((pagado.get(id) ?? 0) - justo)).toBeLessThanOrEqual(
          1 + 1e-9,
        );
      }
    }
  });

  it('si todos comparten todos los productos, nadie paga más de un céntimo que otro', () => {
    const lineas = [333, 101, 99, 1001, 7].map((cents) => ({
      cents,
      participantIds: CASA,
    }));
    const partes = [...totales(lineas).values()];

    expect(Math.max(...partes) - Math.min(...partes)).toBeLessThanOrEqual(1);
  });

  it('un producto sin nadie queda a cuenta del pagador y no genera deuda', () => {
    const [split] = splitReceipt([{ cents: 500, participantIds: [] }], PAGADOR);

    expect(split.debts.size).toBe(0);
    expect(split.payerCents).toBe(500);
  });
});
