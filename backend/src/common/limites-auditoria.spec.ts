import { BadRequestException, ExecutionContext, HttpException } from '@nestjs/common';
import { asegurarRangoDeCalendario, MAX_DIAS_CALENDARIO } from '../availability/calendar-range';
import { DEMASIADAS_PETICIONES, LimitePorIp } from './limite-por-ip.guard';
import { ID_NO_VALIDO, ParseUUIDPipe } from './parse-uuid.pipe';

// Auditoría (Fases 3, 4 y decisiones) · límites que protegen rutas o consultas caras:
// - LimitePorIp: la ruta pública del balance compartido (sin sesión) no sirve para probar códigos
//   de invitación ni para cargar el cálculo de balances;
// - el calendario de la casa no se pide para rangos de años (megas de respuesta y lecturas a Google);
// - un id con forma incorrecta da 400 con un mensaje en español, no el de Nest ni un 500 de Prisma.

describe('LimitePorIp · límite de peticiones por IP en rutas públicas', () => {
  const VENTANA = 15 * 60 * 1000;
  let cabeceras: Record<string, string>;

  const peticionDe = (ip: string) =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({ ip }),
        getResponse: () => ({ setHeader: (nombre: string, valor: string) => (cabeceras[nombre] = valor) }),
      }),
    }) as unknown as ExecutionContext;

  beforeEach(() => {
    cabeceras = {};
    jest.useFakeTimers({ now: new Date('2026-12-14T10:00:00.000Z') });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('deja pasar hasta el límite y después da 429 con Retry-After', () => {
    const guard = new (LimitePorIp(3, VENTANA))();
    for (let i = 0; i < 3; i++) expect(guard.canActivate(peticionDe('1.1.1.1'))).toBe(true);

    let error: unknown;
    try {
      guard.canActivate(peticionDe('1.1.1.1'));
    } catch (e) {
      error = e;
    }

    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(429);
    expect((error as HttpException).message).toBe(DEMASIADAS_PETICIONES);
    expect(cabeceras['Retry-After']).toBe(String(VENTANA / 1000));
  });

  it('cada IP cuenta por separado', () => {
    const guard = new (LimitePorIp(1, VENTANA))();
    guard.canActivate(peticionDe('1.1.1.1'));

    expect(guard.canActivate(peticionDe('2.2.2.2'))).toBe(true);
    expect(() => guard.canActivate(peticionDe('1.1.1.1'))).toThrow(HttpException);
  });

  it('pasada la ventana se vuelve a poder', () => {
    const guard = new (LimitePorIp(1, VENTANA))();
    guard.canActivate(peticionDe('1.1.1.1'));
    expect(() => guard.canActivate(peticionDe('1.1.1.1'))).toThrow(HttpException);

    jest.advanceTimersByTime(VENTANA);

    expect(guard.canActivate(peticionDe('1.1.1.1'))).toBe(true);
  });

  it('cada ruta tiene su propio contador', () => {
    const balance = new (LimitePorIp(1, VENTANA))();
    const otra = new (LimitePorIp(1, VENTANA))();
    balance.canActivate(peticionDe('1.1.1.1'));

    expect(otra.canActivate(peticionDe('1.1.1.1'))).toBe(true);
  });
});

describe('Rango del calendario de la casa', () => {
  const MENSAJE = 'Las fechas del calendario no son válidas';

  it('acepta una semana y un mes entero', () => {
    expect(() => asegurarRangoDeCalendario('2026-12-14', '2026-12-21')).not.toThrow();
    expect(() => asegurarRangoDeCalendario('2026-12-01', '2027-01-01')).not.toThrow();
  });

  it(`no deja pedir más de ${MAX_DIAS_CALENDARIO} días`, () => {
    expect(() => asegurarRangoDeCalendario('2026-01-01', '2026-03-04')).not.toThrow();
    expect(() => asegurarRangoDeCalendario('2026-01-01', '2026-03-05')).toThrow(
      new BadRequestException(`El calendario no puede abarcar más de ${MAX_DIAS_CALENDARIO} días`),
    );
    expect(() => asegurarRangoDeCalendario('2000-01-01', '2099-01-01')).toThrow(BadRequestException);
  });

  it.each([
    ['el fin antes del inicio', '2026-12-21', '2026-12-14'],
    ['el mismo día de inicio y de fin', '2026-12-14', '2026-12-14'],
    ['un día que no existe', '2026-02-30', '2026-03-05'],
    ['un texto que no es una fecha', 'hoy', '2026-12-21'],
  ])('rechaza %s', (_caso, desde, hasta) => {
    expect(() => asegurarRangoDeCalendario(desde, hasta)).toThrow(new BadRequestException(MENSAJE));
  });
});

describe('ParseUUIDPipe · ids de la URL', () => {
  const pipe = new ParseUUIDPipe();
  const meta = { type: 'param' as const, data: 'id' };

  it('acepta un UUID y también los ids de la semilla, sin versión RFC', async () => {
    await expect(pipe.transform('6c5d4e3f-2a19-4876-9b0c-1d2e3f4a5b6c', meta)).resolves.toBe(
      '6c5d4e3f-2a19-4876-9b0c-1d2e3f4a5b6c',
    );
    await expect(pipe.transform('22222222-2222-2222-2222-222222222222', meta)).resolves.toBe(
      '22222222-2222-2222-2222-222222222222',
    );
  });

  it.each([['no-es-un-id'], ['------------------------------------'], ['6c5d4e3f2a1948769b0c1d2e3f4a5b6c']])(
    'rechaza «%s» con el mensaje en español',
    async (valor) => {
      await expect(pipe.transform(valor, meta)).rejects.toThrow(new BadRequestException(ID_NO_VALIDO));
    },
  );
});
