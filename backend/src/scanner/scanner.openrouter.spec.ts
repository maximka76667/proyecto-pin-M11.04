import {
  BadGatewayException,
  BadRequestException,
  GatewayTimeoutException,
  HttpException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiError } from '@google/genai';
import {
  extraerJsonDelTicket,
  TIEMPO_MINIMO_POR_INTENTO_MS,
  TIMEOUT_POR_MODELO_MS,
  TIMEOUT_TOTAL_OPENROUTER_MS,
} from './openrouter';
import { ScannerService } from './scanner.service';

// Gemini y OpenRouter se simulan: los tests no llaman a ninguna API real
const generateContent = jest.fn();
jest.mock('@google/genai', () => ({
  ...jest.requireActual('@google/genai'),
  GoogleGenAI: jest.fn(() => ({ models: { generateContent } })),
}));
const fetchSimulado = jest.fn();

const LECHE = { name: 'Leche entera', quantity: 2, unit_price: '0.95', category: 'supplies' };
const TICKET_JSON = JSON.stringify({ comercio: 'Consum', items: [LECHE] });

// null = sin esa clave (con undefined se usarían los valores por defecto)
function crearServicio(opciones: {
  gemini?: string | null;
  openRouter?: string | null;
  modelos?: string;
  timeoutGemini?: string;
  timeoutTotalGemini?: string;
  timeoutOpenRouter?: string;
  modeloGemini?: string;
  reservaGemini?: string;
} = {}) {
  const { gemini = 'clave-gemini', openRouter = 'clave-openrouter', modelos } = opciones;
  const valores: Record<string, string | undefined> = {
    GEMINI_API_KEY: gemini ?? undefined,
    OPENROUTER_API_KEY: openRouter ?? undefined,
    OPENROUTER_MODELS: modelos,
    GEMINI_TIMEOUT_MS: opciones.timeoutGemini,
    GEMINI_TOTAL_TIMEOUT_MS: opciones.timeoutTotalGemini,
    OPENROUTER_TIMEOUT_MS: opciones.timeoutOpenRouter,
    GEMINI_MODEL: opciones.modeloGemini,
    GEMINI_FALLBACK_MODEL: opciones.reservaGemini,
  };
  const config = { get: (nombre: string) => valores[nombre] };
  return new ScannerService(config as unknown as ConfigService);
}

function crearImagen() {
  return { mimetype: 'image/jpeg', buffer: Buffer.from('foto') } as Express.Multer.File;
}

function respuestaDeOpenRouter(contenido: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => ({ choices: [{ message: { content: contenido } }] }),
    text: async () => JSON.stringify({ error: { message: 'error simulado' } }),
  };
}

describe('ScannerService con el respaldo de OpenRouter', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = fetchSimulado as unknown as typeof fetch;
    for (const nivel of ['log', 'debug', 'warn', 'error'] as const) {
      jest.spyOn(Logger.prototype, nivel).mockImplementation(() => undefined);
    }
    jest.spyOn(Logger, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger, 'warn').mockImplementation(() => undefined);
  });

  it('si Gemini falla, lee el ticket con OpenRouter y manda la imagen y la clave', async () => {
    generateContent.mockRejectedValue(new ApiError({ message: 'quota', status: 429 }));
    fetchSimulado.mockResolvedValue(respuestaDeOpenRouter(TICKET_JSON));

    const resultado = await crearServicio().escanearTicket(crearImagen());

    expect(resultado).toEqual({ comercio: 'Consum', items: [LECHE], provider: 'openrouter' });
    const [url, peticion] = fetchSimulado.mock.calls[0];
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(peticion.headers.Authorization).toBe('Bearer clave-openrouter');
    const cuerpo = JSON.parse(peticion.body);
    expect(cuerpo.model).toBe('nvidia/nemotron-3.5-super-vl:free');
    expect(cuerpo.messages[0].content[1].image_url.url).toBe(
      `data:image/jpeg;base64,${Buffer.from('foto').toString('base64')}`,
    );
  });

  it('si Gemini responde bien, no se llama a OpenRouter', async () => {
    generateContent.mockResolvedValue({ text: TICKET_JSON });

    await crearServicio().escanearTicket(crearImagen());

    expect(fetchSimulado).not.toHaveBeenCalled();
  });

  it('sin clave de OpenRouter, un fallo de Gemini sigue dando 502 como antes', async () => {
    generateContent.mockRejectedValue(new Error('network'));

    await expect(crearServicio({ openRouter: null }).escanearTicket(crearImagen())).rejects.toThrow(
      BadGatewayException,
    );
    expect(fetchSimulado).not.toHaveBeenCalled();
  });

  it('si fallan Gemini y OpenRouter, el cliente recibe el error de Gemini (429)', async () => {
    generateContent.mockRejectedValue(new ApiError({ message: 'quota', status: 429 }));
    fetchSimulado.mockResolvedValue(respuestaDeOpenRouter('', 500));

    const error = await crearServicio().escanearTicket(crearImagen()).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(429);
  });

  it('si Gemini no está configurado, se usa OpenRouter directamente', async () => {
    fetchSimulado.mockResolvedValue(respuestaDeOpenRouter(TICKET_JSON));

    const resultado = await crearServicio({ gemini: null }).escanearTicket(crearImagen());

    expect(resultado.items).toEqual([LECHE]);
    expect(generateContent).not.toHaveBeenCalled();
  });

  it('si solo hay OpenRouter y falla, responde 502', async () => {
    fetchSimulado.mockResolvedValue(respuestaDeOpenRouter('', 500));

    await expect(crearServicio({ gemini: null }).escanearTicket(crearImagen())).rejects.toThrow(
      BadGatewayException,
    );
  });

  it('sin ninguna de las dos claves responde 503', async () => {
    await expect(
      crearServicio({ gemini: null, openRouter: null }).escanearTicket(crearImagen()),
    ).rejects.toThrow(ServiceUnavailableException);
  });

  it('prueba el siguiente modelo si el primero devuelve algo que no es un ticket', async () => {
    generateContent.mockRejectedValue(new Error('network'));
    fetchSimulado
      .mockResolvedValueOnce(respuestaDeOpenRouter('Lo siento, no puedo leer esta imagen'))
      .mockResolvedValueOnce(respuestaDeOpenRouter(TICKET_JSON));

    const resultado = await crearServicio({ modelos: 'modelo/a:free, modelo/b:free' }).escanearTicket(
      crearImagen(),
    );

    expect(resultado.items).toEqual([LECHE]);
    const modelos = fetchSimulado.mock.calls.map(([, peticion]) => JSON.parse(peticion.body).model);
    expect(modelos).toEqual(['modelo/a:free', 'modelo/b:free']);
  });

  it('con una clave rechazada (401) no prueba más modelos', async () => {
    generateContent.mockRejectedValue(new Error('network'));
    fetchSimulado.mockResolvedValue(respuestaDeOpenRouter('', 401));

    await expect(
      crearServicio({ modelos: 'modelo/a:free,modelo/b:free' }).escanearTicket(crearImagen()),
    ).rejects.toThrow(BadGatewayException);
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
  });

  it('un ticket ilegible leído por OpenRouter no se vuelve a intentar con otro proveedor', async () => {
    generateContent.mockRejectedValue(new Error('network'));
    fetchSimulado.mockResolvedValue(respuestaDeOpenRouter('{"comercio": null, "items": []}'));

    await expect(crearServicio().escanearTicket(crearImagen())).rejects.toThrow(
      'Ticket no legible',
    );
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
  });
});

describe('ScannerService con ?provider (un solo lector, sin respaldo automático)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = fetchSimulado as unknown as typeof fetch;
    for (const nivel of ['log', 'debug', 'warn', 'error'] as const) {
      jest.spyOn(Logger.prototype, nivel).mockImplementation(() => undefined);
    }
  });

  it('provider=gemini usa solo Gemini y lo indica en la respuesta', async () => {
    generateContent.mockResolvedValue({ text: TICKET_JSON });

    const resultado = await crearServicio().escanearTicket(crearImagen(), 'gemini');

    expect(resultado.provider).toBe('gemini');
    expect(fetchSimulado).not.toHaveBeenCalled();
  });

  it('provider=gemini no recurre a OpenRouter cuando Gemini falla: la app decide qué hacer', async () => {
    generateContent.mockRejectedValue(new ApiError({ message: 'quota', status: 429 }));

    const error = await crearServicio()
      .escanearTicket(crearImagen(), 'gemini')
      .catch((e: unknown) => e);

    expect((error as HttpException).getStatus()).toBe(429);
    expect(fetchSimulado).not.toHaveBeenCalled();
  });

  it('provider=openrouter usa solo OpenRouter y lo indica en la respuesta', async () => {
    fetchSimulado.mockResolvedValue(respuestaDeOpenRouter(TICKET_JSON));

    const resultado = await crearServicio().escanearTicket(crearImagen(), 'openrouter');

    expect(resultado.provider).toBe('openrouter');
    expect(generateContent).not.toHaveBeenCalled();
  });

  it('provider=openrouter sin clave de OpenRouter responde 503', async () => {
    await expect(
      crearServicio({ openRouter: null }).escanearTicket(crearImagen(), 'openrouter'),
    ).rejects.toThrow(ServiceUnavailableException);
    expect(generateContent).not.toHaveBeenCalled();
  });

  it('provider=gemini sin clave de Gemini responde 503 aunque haya clave de OpenRouter', async () => {
    await expect(
      crearServicio({ gemini: null }).escanearTicket(crearImagen(), 'gemini'),
    ).rejects.toThrow(ServiceUnavailableException);
    expect(fetchSimulado).not.toHaveBeenCalled();
  });

  it('provider=openrouter responde 502 si OpenRouter falla', async () => {
    fetchSimulado.mockResolvedValue(respuestaDeOpenRouter('', 500));

    await expect(
      crearServicio().escanearTicket(crearImagen(), 'openrouter'),
    ).rejects.toThrow(BadGatewayException);
  });

  it('un provider desconocido responde 400 y no llama a ningún lector', async () => {
    await expect(crearServicio().escanearTicket(crearImagen(), 'chatgpt')).rejects.toThrow(
      BadRequestException,
    );
    expect(generateContent).not.toHaveBeenCalled();
    expect(fetchSimulado).not.toHaveBeenCalled();
  });

  it('sin provider se indica qué lector respondió: Gemini si funciona, OpenRouter si ha sido el respaldo', async () => {
    generateContent.mockResolvedValueOnce({ text: TICKET_JSON });
    expect((await crearServicio().escanearTicket(crearImagen())).provider).toBe('gemini');

    generateContent.mockRejectedValueOnce(new Error('network'));
    fetchSimulado.mockResolvedValue(respuestaDeOpenRouter(TICKET_JSON));
    expect((await crearServicio().escanearTicket(crearImagen())).provider).toBe('openrouter');
  });
});

// Como el SDK de Gemini y fetch de verdad: la petición se rechaza cuando salta la señal de corte
function geminiQueNoResponde() {
  generateContent.mockImplementation(
    ({ config }: { config: { abortSignal: AbortSignal } }) =>
      new Promise((_, rechazar) => {
        config.abortSignal.addEventListener('abort', () =>
          rechazar(new DOMException('This operation was aborted', 'AbortError')),
        );
      }),
  );
}

function openRouterQueNoResponde() {
  fetchSimulado.mockImplementation(
    (_url: string, { signal }: { signal: AbortSignal }) =>
      new Promise((_, rechazar) => {
        signal.addEventListener('abort', () =>
          rechazar(new DOMException('The operation was aborted due to timeout', 'TimeoutError')),
        );
      }),
  );
}

describe('ScannerService: tiempos máximos', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    generateContent.mockReset();
    fetchSimulado.mockReset();
    global.fetch = fetchSimulado as unknown as typeof fetch;
    for (const nivel of ['log', 'debug', 'warn', 'error'] as const) {
      jest.spyOn(Logger.prototype, nivel).mockImplementation(() => undefined);
    }
  });

  it('cada petición a Gemini y a OpenRouter lleva una señal de corte', async () => {
    generateContent.mockRejectedValueOnce(new Error('network'));
    fetchSimulado.mockResolvedValue(respuestaDeOpenRouter(TICKET_JSON));

    await crearServicio().escanearTicket(crearImagen());

    expect(generateContent.mock.calls[0][0].config.abortSignal).toBeInstanceOf(AbortSignal);
    expect(fetchSimulado.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });

  it('si Gemini no responde a tiempo con ?provider=gemini, responde 504', async () => {
    geminiQueNoResponde();

    const error = await crearServicio({ timeoutGemini: '30' })
      .escanearTicket(crearImagen(), 'gemini')
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(GatewayTimeoutException);
    expect(fetchSimulado).not.toHaveBeenCalled();
  });

  it('si Gemini no responde a tiempo sin provider, se pasa a OpenRouter', async () => {
    geminiQueNoResponde();
    fetchSimulado.mockResolvedValue(respuestaDeOpenRouter(TICKET_JSON));

    const resultado = await crearServicio({ timeoutGemini: '30' }).escanearTicket(crearImagen());

    expect(resultado.provider).toBe('openrouter');
  });

  it('un valor de GEMINI_TIMEOUT_MS que no es un número se ignora y se usa el de por defecto', async () => {
    generateContent.mockResolvedValue({ text: TICKET_JSON });

    const resultado = await crearServicio({ timeoutGemini: 'mucho' }).escanearTicket(crearImagen());

    expect(resultado.provider).toBe('gemini');
    expect(generateContent.mock.calls[0][0].config.abortSignal.aborted).toBe(false);
  });

  it('si OpenRouter agota el tiempo total, no se prueban más modelos y responde 502', async () => {
    openRouterQueNoResponde();

    await expect(
      crearServicio({
        gemini: null,
        modelos: 'modelo/a:free,modelo/b:free',
        timeoutOpenRouter: '40',
      }).escanearTicket(crearImagen()),
    ).rejects.toThrow(BadGatewayException);
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
  });

  it('el primer modelo se intenta siempre, aunque el tiempo total configurado sea muy corto', async () => {
    fetchSimulado.mockResolvedValue(respuestaDeOpenRouter(TICKET_JSON));

    const resultado = await crearServicio({
      gemini: null,
      timeoutOpenRouter: '1',
    }).escanearTicket(crearImagen());

    expect(resultado.provider).toBe('openrouter');
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
  });
});

describe('ScannerService: Gemini saturado, reintentos y modelo de reserva', () => {
  const ERROR_503 = new ApiError({
    message: 'This model is currently experiencing high demand',
    status: 503,
  });
  const modelosPedidos = () =>
    generateContent.mock.calls.map(([peticion]: [{ model: string }]) => peticion.model);

  beforeEach(() => {
    jest.clearAllMocks();
    generateContent.mockReset();
    fetchSimulado.mockReset();
    global.fetch = fetchSimulado as unknown as typeof fetch;
    for (const nivel of ['log', 'debug', 'warn', 'error'] as const) {
      jest.spyOn(Logger.prototype, nivel).mockImplementation(() => undefined);
    }
  });

  it('por defecto lee con gemini-3.5-flash-lite', async () => {
    generateContent.mockResolvedValue({ text: TICKET_JSON });

    await crearServicio().escanearTicket(crearImagen(), 'gemini');

    expect(modelosPedidos()).toEqual(['gemini-3.5-flash-lite']);
  });

  it('si está saturado (503), lo repite con el mismo modelo y lee el ticket', async () => {
    generateContent.mockRejectedValueOnce(ERROR_503).mockResolvedValueOnce({ text: TICKET_JSON });

    const resultado = await crearServicio().escanearTicket(crearImagen(), 'gemini');

    expect(resultado.provider).toBe('gemini');
    expect(modelosPedidos()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.5-flash-lite']);
  });

  it('si sigue saturado, pasa al modelo de reserva (gemini-3.1-flash-lite)', async () => {
    generateContent
      .mockRejectedValueOnce(ERROR_503)
      .mockRejectedValueOnce(ERROR_503)
      .mockResolvedValueOnce({ text: TICKET_JSON });

    const resultado = await crearServicio().escanearTicket(crearImagen(), 'gemini');

    expect(resultado.provider).toBe('gemini');
    expect(modelosPedidos()).toEqual([
      'gemini-3.5-flash-lite',
      'gemini-3.5-flash-lite',
      'gemini-3.1-flash-lite',
    ]);
  });

  it.each([
    ['sin cupo (429)', new ApiError({ message: 'quota', status: 429 })],
    ['un modelo que ya no existe (404)', new ApiError({ message: 'not found', status: 404 })],
    ['un fallo de red', new Error('fetch failed')],
  ])('con %s no repite el mismo modelo: pasa directamente al de reserva', async (_, error) => {
    generateContent.mockRejectedValueOnce(error).mockResolvedValueOnce({ text: TICKET_JSON });

    await crearServicio().escanearTicket(crearImagen(), 'gemini');

    expect(modelosPedidos()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
  });

  it('si el principal no responde a tiempo, prueba el de reserva', async () => {
    geminiQueNoResponde();

    const error = await crearServicio({ timeoutGemini: '30' })
      .escanearTicket(crearImagen(), 'gemini')
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(GatewayTimeoutException);
    expect(modelosPedidos()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
  });

  it('si fallan los dos modelos de Gemini, sin provider lee OpenRouter', async () => {
    generateContent.mockRejectedValue(ERROR_503);
    fetchSimulado.mockResolvedValue(respuestaDeOpenRouter(TICKET_JSON));

    const resultado = await crearServicio().escanearTicket(crearImagen());

    expect(resultado.provider).toBe('openrouter');
    expect(generateContent).toHaveBeenCalledTimes(4);
  });

  it('con una clave que no vale no prueba más modelos: 503', async () => {
    generateContent.mockRejectedValue(
      new ApiError({ message: 'API key not valid. Please pass a valid API key.', status: 400 }),
    );

    const error = await crearServicio({ openRouter: null })
      .escanearTicket(crearImagen())
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect(generateContent).toHaveBeenCalledTimes(1);
  });

  it('un 400 de la foto no se repite ni pasa al de reserva', async () => {
    generateContent.mockRejectedValue(new ApiError({ message: 'Invalid image', status: 400 }));

    await expect(
      crearServicio({ openRouter: null }).escanearTicket(crearImagen()),
    ).rejects.toThrow(BadGatewayException);
    expect(generateContent).toHaveBeenCalledTimes(1);
  });

  it('con GEMINI_FALLBACK_MODEL vacío solo usa el principal', async () => {
    generateContent.mockRejectedValue(ERROR_503);

    await crearServicio({ reservaGemini: '', openRouter: null })
      .escanearTicket(crearImagen())
      .catch(() => undefined);

    expect(modelosPedidos()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.5-flash-lite']);
  });

  it('GEMINI_MODEL y GEMINI_FALLBACK_MODEL cambian los modelos', async () => {
    generateContent.mockRejectedValueOnce(new ApiError({ message: 'quota', status: 429 }));
    generateContent.mockResolvedValueOnce({ text: TICKET_JSON });

    await crearServicio({ modeloGemini: 'modelo-a', reservaGemini: 'modelo-b' }).escanearTicket(
      crearImagen(),
      'gemini',
    );

    expect(modelosPedidos()).toEqual(['modelo-a', 'modelo-b']);
  });

  it('pasado el tiempo total de Gemini no hace más intentos', async () => {
    geminiQueNoResponde();

    await crearServicio({ timeoutGemini: '30', timeoutTotalGemini: '20' })
      .escanearTicket(crearImagen(), 'gemini')
      .catch(() => undefined);

    // El primero se intenta siempre; al de reserva ya no le queda tiempo
    expect(generateContent).toHaveBeenCalledTimes(1);
  });

  it('con los tiempos por defecto de OpenRouter, si el primer modelo agota el suyo aún se prueba el segundo', () => {
    expect(TIMEOUT_TOTAL_OPENROUTER_MS - TIMEOUT_POR_MODELO_MS).toBeGreaterThanOrEqual(
      TIEMPO_MINIMO_POR_INTENTO_MS,
    );
  });
});

describe('extraerJsonDelTicket', () => {
  it('quita el bloque de código que algunos modelos añaden', () => {
    expect(extraerJsonDelTicket(`\`\`\`json\n${TICKET_JSON}\n\`\`\``)).toBe(TICKET_JSON);
  });

  it('ignora texto antes y después del JSON', () => {
    expect(extraerJsonDelTicket(`Aquí tienes: ${TICKET_JSON} Espero que sirva.`)).toBe(TICKET_JSON);
  });

  it('acepta el contenido como lista de partes', () => {
    expect(extraerJsonDelTicket([{ text: TICKET_JSON.slice(0, 10) }, { text: TICKET_JSON.slice(10) }])).toBe(
      TICKET_JSON,
    );
  });

  it.each([
    ['texto sin JSON', 'no hay nada que leer'],
    ['JSON roto', '{"items": ['],
    ['JSON sin items', '{"comercio": "Consum"}'],
    ['items que no es una lista', '{"items": "nada"}'],
    ['contenido vacío', ''],
    ['contenido que no es texto', null],
  ])('devuelve null con %s', (_caso, contenido) => {
    expect(extraerJsonDelTicket(contenido)).toBeNull();
  });
});
