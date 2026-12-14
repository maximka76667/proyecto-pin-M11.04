import { ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma, TransactionCategory } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import { TransactionsService } from './transactions.service';

const PISO = 'piso-1';
const VICENTE = 'user-vicente';
const JOAN = 'user-joan';
const MIEMBROS: Miembro[] = [
  { user_id: VICENTE, apartment_id: PISO },
  { user_id: JOAN, apartment_id: PISO },
];

const YA_AVISADO = 'Ya has avisado de este pago; falta que lo confirme';
const YA_NO_PENDIENTE = 'Este pago ya no está pendiente de confirmar';

// Todo aviso de pago pertenece a una liquidación (un Expense de tipo SETTLEMENT)
const LIQUIDACION = 'liquidacion-1';

type Fila = {
  [campo: string]: unknown;
  id: string;
  apartment_id: string;
  from_user_id: string;
  to_user_id: string;
  amount: string;
  category: TransactionCategory;
};

// Una fila cualquiera: la base falsa guarda igual las deudas (Transaction) y los gastos (Expense)
type Registro = { [campo: string]: unknown; id: string };

type Miembro = { user_id: string; apartment_id: string };
type Where = Record<string, unknown>;
type Select = Record<string, boolean>;

// Joan adelanta 42,95 € por Vicente, así que Vicente le debe 42,95 €
function gastoDeJoan(): Fila {
  return {
    id: 'gasto-1',
    apartment_id: PISO,
    from_user_id: JOAN,
    to_user_id: VICENTE,
    amount: '42.95',
    category: TransactionCategory.supplies,
  };
}

// Vicente ya ha avisado de que le ha pagado esa deuda a Joan
function avisoDeVicente(): Fila {
  return {
    id: 'aviso-previo',
    apartment_id: PISO,
    from_user_id: VICENTE,
    to_user_id: JOAN,
    amount: '42.95',
    category: TransactionCategory.pending,
    expense_id: LIQUIDACION,
  };
}

// La liquidación de ese aviso, todavía pendiente
function liquidacionPendiente(): Registro {
  return {
    id: LIQUIDACION,
    type: 'SETTLEMENT',
    payer_id: VICENTE,
    category: TransactionCategory.pending,
    total_amount: '42.95',
  };
}

const categoriaDe = (tabla: Registro[], id: string) =>
  tabla.find((fila) => fila.id === id)?.category;

function prismaError(code: string) {
  return new Prisma.PrismaClientKnownRequestError(`Error simulado ${code}`, {
    code,
    clientVersion: Prisma.prismaVersion.client,
  });
}

// Igualdad y { not: valor }, que es lo que usa el balance para excluir los avisos pendientes
function cumple(fila: Registro, where: Where = {}) {
  return Object.entries(where).every(([campo, condicion]) => {
    if (condicion === undefined) return true;
    if (typeof condicion === 'object' && condicion !== null && 'not' in condicion) {
      return fila[campo] !== condicion.not;
    }
    return fila[campo] === condicion;
  });
}

function elegir(fila: Registro, select?: Select) {
  if (!select) return { ...fila };
  return Object.fromEntries(
    Object.keys(select)
      .filter((campo) => select[campo])
      .map((campo) => [campo, fila[campo]]),
  );
}

// Base de datos falsa con filas de verdad. Cada operación aplica su efecto en el momento
// en que se llama, así que el orden en que se intercalan dos peticiones simultáneas es
// determinista. update y delete exigen que la fila cumpla todo el where y, si no, lanzan
// P2025 como Prisma: es lo que delata una escritura que no lleva sus condiciones.
function crearBaseFalsa(filas: Fila[], miembros: Miembro[], gastos: Registro[] = []) {
  const registro: string[] = [];
  const opcionesTransacciones: unknown[] = [];
  let abortarSiguiente = false;
  let siguienteId = 0;

  const indiceQueCumple = (tabla: Registro[], where: Where) => {
    const indice = tabla.findIndex((fila) => cumple(fila, where));
    if (indice === -1) throw prismaError("P2025");
    return indice;
  };

  type Nuevo = Omit<Registro, "id"> & { id?: string };

  // Las operaciones de una tabla. prefijoId da el id a las filas que se crean sin id
  const operaciones = (prefijo: string, tabla: Registro[], prefijoId: string) => ({
    findMany: ({ where, select, distinct }: { where?: Where; select?: Select; distinct?: string[] }) => {
      registro.push(`${prefijo}findMany`);
      let resultado = tabla.filter((fila) => cumple(fila, where));
      if (distinct) {
        const [campo] = distinct;
        const vistos = new Set<unknown>();
        resultado = resultado.filter((fila) => !vistos.has(fila[campo]) && vistos.add(fila[campo]));
      }
      return Promise.resolve(resultado.map((fila) => elegir(fila, select)));
    },
    aggregate: ({ where }: { where?: Where }) => {
      registro.push(`${prefijo}aggregate`);
      const coinciden = tabla.filter((fila) => cumple(fila, where));
      // Prisma devuelve null, no 0, cuando no hay filas que sumar
      const amount = coinciden.length
        ? coinciden.reduce((centimos, fila) => centimos + Math.round(Number(fila.amount) * 100), 0) / 100
        : null;
      return Promise.resolve({ _sum: { amount } });
    },
    findFirst: ({ where, select }: { where?: Where; select?: Select }) => {
      registro.push(`${prefijo}findFirst`);
      const fila = tabla.find((candidata) => cumple(candidata, where));
      return Promise.resolve(fila ? elegir(fila, select) : null);
    },
    findUnique: ({ where, select }: { where: Where; select?: Select }) => {
      registro.push(`${prefijo}findUnique`);
      const fila = tabla.find((candidata) => cumple(candidata, where));
      return Promise.resolve(fila ? elegir(fila, select) : null);
    },
    create: ({ data }: { data: Nuevo }) => {
      registro.push(`${prefijo}create`);
      const fila = { id: `${prefijoId}-${++siguienteId}`, ...data } as Registro;
      tabla.push(fila);
      return Promise.resolve({ ...fila });
    },
    createMany: ({ data }: { data: Nuevo[] }) => {
      registro.push(`${prefijo}createMany`);
      for (const fila of data) {
        tabla.push({ id: `${prefijoId}-${++siguienteId}`, ...fila } as Registro);
      }
      return Promise.resolve({ count: data.length });
    },
    update: ({ where, data }: { where: Where; data: Partial<Registro> }) => {
      registro.push(`${prefijo}update`);
      try {
        const fila = tabla[indiceQueCumple(tabla, where)];
        Object.assign(fila, data);
        return Promise.resolve({ ...fila });
      } catch (error) {
        return Promise.reject(error as Error);
      }
    },
    delete: ({ where }: { where: Where }) => {
      registro.push(`${prefijo}delete`);
      try {
        const [fila] = tabla.splice(indiceQueCumple(tabla, where), 1);
        return Promise.resolve({ ...fila });
      } catch (error) {
        return Promise.reject(error as Error);
      }
    },
  });

  const tx = {
    transaction: operaciones("tx.", filas, "aviso"),
    expense: operaciones("tx.expense.", gastos, "gasto"),
  };

  const cliente = {
    transaction: operaciones('', filas, 'aviso'),
    userApartment: {
      findUnique: ({ where }: { where: { user_id_apartment_id: Miembro } }) => {
        const { user_id, apartment_id } = where.user_id_apartment_id;
        const miembro = miembros.find(
          (m) => m.user_id === user_id && m.apartment_id === apartment_id,
        );
        return Promise.resolve(miembro ? { user_id } : null);
      },
    },
    $transaction: (fn: (cliente: typeof tx) => Promise<unknown>, opciones?: unknown) => {
      opcionesTransacciones.push(opciones);
      if (abortarSiguiente) {
        abortarSiguiente = false;
        // Así responde Prisma cuando Postgres aborta una transacción Serializable
        // porque otra que corría a la vez leyó y escribió lo mismo
        return Promise.reject(prismaError('P2034'));
      }
      return fn(tx);
    },
  };

  return {
    cliente,
    filas,
    gastos,
    registro,
    opcionesTransacciones,
    abortarSiguienteTransaccion: () => {
      abortarSiguiente = true;
    },
    avisosPendientes: () =>
      filas.filter((fila) => fila.category === TransactionCategory.pending),
  };
}

async function preparar(filasIniciales: Fila[], gastosIniciales: Registro[] = []) {
  const base = crearBaseFalsa(filasIniciales, MIEMBROS, gastosIniciales);
  const module: TestingModule = await Test.createTestingModule({
    providers: [
      TransactionsService,
      { provide: PrismaService, useValue: base.cliente },
      { provide: UsersService, useValue: { getUserNames: jest.fn().mockResolvedValue({}) } },
    ],
  }).compile();

  return { service: module.get<TransactionsService>(TransactionsService), base };
}

function esConflicto(resultado: PromiseSettledResult<unknown>, mensaje: string) {
  expect(resultado.status).toBe('rejected');
  const motivo: unknown = (resultado as PromiseRejectedResult).reason;
  expect(motivo).toBeInstanceOf(ConflictException);
  expect((motivo as ConflictException).message).toBe(mensaje);
}

describe('Saldar deudas con peticiones simultáneas', () => {
  const pagoAJoan = { acreedor_id: JOAN, amount: '42.95' };

  describe('avisos de pago duplicados (markAsPaid)', () => {
    it('crea un único aviso pendiente con el importe que calcula el servidor', async () => {
      const { service, base } = await preparar([gastoDeJoan()]);

      await service.markAsPaid(PISO, VICENTE, pagoAJoan);

      expect(base.avisosPendientes()).toEqual([
        expect.objectContaining({
          apartment_id: PISO,
          from_user_id: VICENTE,
          to_user_id: JOAN,
          amount: '42.95',
        }),
      ]);
    });

    it('comprueba y crea el aviso dentro de una transacción Serializable', async () => {
      const { service, base } = await preparar([gastoDeJoan()]);

      await service.markAsPaid(PISO, VICENTE, pagoAJoan);

      expect(base.opcionesTransacciones).toEqual([
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      ]);
      // Si la comprobación (el saldo del deudor) o la creación se hicieran fuera de la
      // transacción, Postgres no podría detectar la otra petición simultánea
      expect(base.registro).toEqual(
        expect.arrayContaining(['tx.aggregate', 'tx.expense.create', 'tx.createMany']),
      );
      expect(base.registro).not.toContain('findFirst');
      expect(base.registro).not.toContain('expense.create');
      expect(base.registro).not.toContain('createMany');
    });

    it('si Postgres aborta la transacción por otra petición simultánea (P2034), responde 409 y no crea el aviso', async () => {
      const { service, base } = await preparar([gastoDeJoan()]);
      base.abortarSiguienteTransaccion();

      const [resultado] = await Promise.allSettled([
        service.markAsPaid(PISO, VICENTE, pagoAJoan),
      ]);

      esConflicto(resultado, YA_AVISADO);
      expect(base.avisosPendientes()).toEqual([]);
    });

    it('un segundo aviso para la misma deuda da 409 y sigue habiendo uno solo', async () => {
      const { service, base } = await preparar([gastoDeJoan()]);
      await service.markAsPaid(PISO, VICENTE, pagoAJoan);

      const [segundo] = await Promise.allSettled([
        service.markAsPaid(PISO, VICENTE, pagoAJoan),
      ]);

      esConflicto(segundo, YA_AVISADO);
      expect(base.avisosPendientes()).toHaveLength(1);
    });
  });

  describe('confirmar y rechazar el mismo aviso a la vez', () => {
    // Las dos peticiones comprueban el aviso antes de que ninguna escriba: eso es la carrera.
    // Si el test dejara de intercalarlas, fallaría aquí en vez de pasar sin probar nada
    const lasDosComprobaronAntesDeEscribir = (registro: string[]) =>
      expect(registro.slice(0, 2)).toEqual(['findUnique', 'findUnique']);

    it('si confirmar escribe primero, rechazar da 409 y el pago confirmado no se borra', async () => {
      const { service, base } = await preparar([gastoDeJoan(), avisoDeVicente()], [liquidacionPendiente()]);

      const [confirmar, rechazar] = await Promise.allSettled([
        service.confirmPayment('aviso-previo', JOAN),
        service.rejectPayment('aviso-previo', JOAN),
      ]);

      lasDosComprobaronAntesDeEscribir(base.registro);
      expect(confirmar.status).toBe('fulfilled');
      esConflicto(rechazar, YA_NO_PENDIENTE);
      expect(base.filas.find((fila) => fila.id === 'aviso-previo')?.category).toBe(
        TransactionCategory.payment,
      );
      // Ni el aviso ni su liquidación se borran: las dos pasan a pago
      expect(categoriaDe(base.gastos, LIQUIDACION)).toBe(TransactionCategory.payment);
    });

    it('si rechazar escribe primero, confirmar da 409 y el aviso queda borrado', async () => {
      const { service, base } = await preparar([gastoDeJoan(), avisoDeVicente()], [liquidacionPendiente()]);

      const [rechazar, confirmar] = await Promise.allSettled([
        service.rejectPayment('aviso-previo', JOAN),
        service.confirmPayment('aviso-previo', JOAN),
      ]);

      lasDosComprobaronAntesDeEscribir(base.registro);
      expect(rechazar.status).toBe('fulfilled');
      esConflicto(confirmar, YA_NO_PENDIENTE);
      expect(base.filas.find((fila) => fila.id === 'aviso-previo')).toBeUndefined();
      expect(
        base.filas.some((fila) => fila.category === TransactionCategory.payment),
      ).toBe(false);
      // Sin esto quedaría una liquidación sin ninguna deuda
      expect(base.gastos).toEqual([]);
    });
  });

  // Una liquidación es un gasto (SETTLEMENT) que paga el deudor y debe entero el acreedor. Su
  // estado (pendiente, pagado) va a la vez en el gasto y en su deuda
  describe('liquidaciones como gasto (Expense)', () => {
    it('markAsPaid crea la liquidación y su deuda juntas, dentro de la transacción', async () => {
      const { service, base } = await preparar([gastoDeJoan()]);

      await service.markAsPaid(PISO, VICENTE, pagoAJoan);

      // Paga Vicente y lo debe entero Joan (el acreedor): Vicente no reparte el gasto
      expect(base.gastos).toEqual([
        expect.objectContaining({
          type: 'SETTLEMENT',
          apartment_id: PISO,
          payer_id: VICENTE,
          total_amount: '42.95',
          category: TransactionCategory.pending,
          payer_participates: false,
        }),
      ]);
      expect(base.avisosPendientes()).toEqual([
        expect.objectContaining({
          from_user_id: VICENTE,
          to_user_id: JOAN,
          amount: '42.95',
          expense_id: base.gastos[0].id,
        }),
      ]);
    });

    it('si Postgres aborta la transacción (P2034) no queda ni liquidación ni aviso', async () => {
      const { service, base } = await preparar([gastoDeJoan()]);
      base.abortarSiguienteTransaccion();

      const [resultado] = await Promise.allSettled([service.markAsPaid(PISO, VICENTE, pagoAJoan)]);

      esConflicto(resultado, YA_AVISADO);
      expect(base.gastos).toEqual([]);
      expect(base.avisosPendientes()).toEqual([]);
    });

    it('confirmar cambia a pago la deuda y su liquidación', async () => {
      const { service, base } = await preparar(
        [gastoDeJoan(), avisoDeVicente()],
        [liquidacionPendiente()],
      );

      await service.confirmPayment('aviso-previo', JOAN);

      expect(categoriaDe(base.filas, 'aviso-previo')).toBe(TransactionCategory.payment);
      expect(categoriaDe(base.gastos, LIQUIDACION)).toBe(TransactionCategory.payment);
      // La escritura con condiciones va la primera y la liquidación se toca después. Ya no se
      // leen saldos: el aviso contaba como pagado desde que se hizo, así que confirmarlo no
      // cambia el balance de nadie
      expect(base.registro.filter((paso) => paso.startsWith('tx.'))).toEqual([
        'tx.update',
        'tx.expense.update',
      ]);
    });

    it('rechazar borra el aviso y también su liquidación', async () => {
      const { service, base } = await preparar(
        [gastoDeJoan(), avisoDeVicente()],
        [liquidacionPendiente()],
      );

      await service.rejectPayment('aviso-previo', JOAN);

      expect(base.filas.find((fila) => fila.id === 'aviso-previo')).toBeUndefined();
      // Sin esto quedaría un gasto sin ninguna deuda
      expect(base.gastos).toEqual([]);
    });
  });

});

// Quien avisa de un pago no sigue debiendo mientras el acreedor lo confirma: el aviso cuenta ya
// como pagado en el balance y en las deudas, también los avisos que se hicieron antes de este
// cambio (el balance se calcula cada vez a partir de las filas). Si se rechaza, la deuda vuelve
describe('Un aviso de pago pendiente cuenta ya como pagado', () => {
  // Después del aviso, Vicente paga una compra y Joan le debe 5,60 €. Es el caso de la app: la
  // deuda vieja ya está avisada y solo queda el dinero nuevo, a favor de Vicente
  function compraDeVicente(): Fila {
    return {
      id: 'gasto-2',
      apartment_id: PISO,
      from_user_id: VICENTE,
      to_user_id: JOAN,
      amount: '5.60',
      category: TransactionCategory.supplies,
    };
  }

  // Otro gasto de Joan por Vicente, apuntado después del aviso
  function otroGastoDeJoan(): Fila {
    return {
      id: 'gasto-3',
      apartment_id: PISO,
      from_user_id: JOAN,
      to_user_id: VICENTE,
      amount: '10.00',
      category: TransactionCategory.supplies,
    };
  }

  const conAvisoYCompra = () =>
    preparar([gastoDeJoan(), avisoDeVicente(), compraDeVicente()], [liquidacionPendiente()]);

  it('con un aviso ya guardado y un gasto nuevo después, a quien avisó le deben solo el dinero nuevo', async () => {
    const { service } = await conAvisoYCompra();

    const deVicente = await service.getPersonalSummary(PISO, VICENTE);
    const deJoan = await service.getPersonalSummary(PISO, JOAN);

    // Sin contar el aviso, Vicente aún debería 42,95 − 5,60 = 37,35 €
    expect(deVicente.miResumen).toEqual(
      expect.objectContaining({ esDeudor: false, monto: 5.6 }),
    );
    expect(deJoan.miResumen).toEqual(expect.objectContaining({ esDeudor: true, monto: 5.6 }));
  });

  it('en las deudas sale el dinero nuevo por pagar y, aparte, el aviso pendiente de confirmar', async () => {
    const { service } = await conAvisoYCompra();

    const deudas = await service.getSettleUp(PISO, VICENTE);

    expect(deudas).toEqual([
      expect.objectContaining({
        deudorId: JOAN,
        acreedorId: VICENTE,
        monto: 5.6,
        estado: 'por_pagar',
        pagoPendienteId: null,
        rol: 'acreedor',
        acciones: [],
      }),
      expect.objectContaining({
        deudorId: VICENTE,
        acreedorId: JOAN,
        monto: 42.95,
        estado: 'pendiente_confirmacion',
        pagoPendienteId: 'aviso-previo',
        rol: 'deudor',
        acciones: [],
      }),
    ]);
  });

  it('confirmar el aviso no cambia el balance ni da conflicto', async () => {
    const { service } = await conAvisoYCompra();

    await expect(service.confirmPayment('aviso-previo', JOAN)).resolves.toBeDefined();

    const deVicente = await service.getPersonalSummary(PISO, VICENTE);
    expect(deVicente.miResumen).toEqual(
      expect.objectContaining({ esDeudor: false, monto: 5.6 }),
    );
  });

  it('rechazar el aviso lo borra y la deuda vuelve', async () => {
    const { service } = await conAvisoYCompra();

    await service.rejectPayment('aviso-previo', JOAN);

    const deVicente = await service.getPersonalSummary(PISO, VICENTE);
    expect(deVicente.miResumen).toEqual(
      expect.objectContaining({ esDeudor: true, monto: 37.35 }),
    );
  });

  it('una deuda nueva después del aviso se puede avisar; repetir ese aviso da 409', async () => {
    const { service, base } = await preparar(
      [gastoDeJoan(), avisoDeVicente(), otroGastoDeJoan()],
      [liquidacionPendiente()],
    );
    const pagoNuevo = { acreedor_id: JOAN, amount: '10.00' };

    await service.markAsPaid(PISO, VICENTE, pagoNuevo);
    const [repetido] = await Promise.allSettled([service.markAsPaid(PISO, VICENTE, pagoNuevo)]);

    esConflicto(repetido, YA_AVISADO);
    expect(base.avisosPendientes().map((aviso) => aviso.amount)).toEqual(['42.95', '10.00']);
    const deVicente = await service.getPersonalSummary(PISO, VICENTE);
    expect(deVicente.miResumen).toEqual(expect.objectContaining({ esDeudor: false, monto: 0 }));
  });
});
