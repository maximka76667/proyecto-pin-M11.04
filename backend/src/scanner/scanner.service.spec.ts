import {
  BadGatewayException,
  BadRequestException,
  HttpException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiError } from '@google/genai';
import { ScannerService } from './scanner.service';

// Se sustituye el cliente de Gemini para que los tests no llamen a la API real
const generateContent = jest.fn();
jest.mock('@google/genai', () => ({
  ...jest.requireActual('@google/genai'),
  GoogleGenAI: jest.fn(() => ({ models: { generateContent } })),
}));

// null = sin clave configurada (con undefined se usaría el valor por defecto)
function crearServicio(clave: string | null = 'clave-de-prueba') {
  const config = {
    get: (nombre: string) => (nombre === 'GEMINI_API_KEY' ? (clave ?? undefined) : undefined),
  };
  return new ScannerService(config as unknown as ConfigService);
}

function crearImagen(mimetype = 'image/jpeg') {
  return { mimetype, buffer: Buffer.from('foto') } as Express.Multer.File;
}

function respuestaDeGemini(datos: unknown) {
  generateContent.mockResolvedValue({ text: JSON.stringify(datos) });
}

describe('ScannerService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // El servicio registra cada escaneo y los errores de Gemini; en los tests solo ensuciaría la salida
    for (const nivel of ['log', 'debug', 'error'] as const) {
      jest.spyOn(Logger.prototype, nivel).mockImplementation(() => undefined);
    }
  });

  it('devuelve los productos del ticket leídos por Gemini', async () => {
    const productos = [
      { name: 'Leche entera', quantity: 2, unit_price: '0.95', category: 'supplies' },
      { name: 'Bombilla LED', quantity: 1, unit_price: '3.50', category: 'maintenance' },
    ];
    respuestaDeGemini({ comercio: 'Mercadona', items: productos });

    const resultado = await crearServicio().escanearTicket(crearImagen());

    expect(resultado).toEqual({ comercio: 'Mercadona', items: productos, provider: 'gemini' });
    const peticion = generateContent.mock.calls[0][0];
    expect(peticion.contents[0].parts[0].inlineData).toEqual({
      mimeType: 'image/jpeg',
      data: Buffer.from('foto').toString('base64'),
    });
  });

  // Auditoría del 12-12: el texto es el ticket de alguien (qué compra, dónde, a veces su nombre o
  // su tarjeta) y no debe acabar en los logs del servidor; solo su tamaño
  it('no escribe en el log nada de lo que pone el ticket', async () => {
    respuestaDeGemini({
      comercio: 'Farmacia Ruiz',
      items: [{ name: 'Test de embarazo', quantity: 1, unit_price: '9.95', category: 'supplies' }],
      tarjeta: '**** 4821 MARIA LOPEZ',
    });

    await crearServicio().escanearTicket(crearImagen());

    const escrito = (['log', 'debug', 'error'] as const)
      .flatMap((nivel) => (Logger.prototype[nivel] as unknown as jest.Mock).mock.calls)
      .flat()
      .map(String)
      .join('\n');
    expect(escrito).not.toContain('Farmacia Ruiz');
    expect(escrito).not.toContain('embarazo');
    expect(escrito).not.toContain('4821');
    expect(escrito).toMatch(/Gemini raw response: \d+ caracteres/);
  });

  it('corrige precios, cantidades y categorías que no tienen el formato esperado', async () => {
    respuestaDeGemini({
      comercio: '  ',
      items: [
        { name: ' Pan ', quantity: 0, unit_price: '1,5 €', category: 'payment' },
        { name: '', quantity: 1.5, unit_price: '2.00', category: 'supplies' },
        { name: 'Ilegible', quantity: 1, unit_price: '0', category: 'supplies' },
      ],
    });

    const resultado = await crearServicio().escanearTicket(crearImagen());

    expect(resultado).toEqual({
      comercio: null,
      provider: 'gemini',
      items: [
        { name: 'Pan', quantity: 1, unit_price: '1.50', category: 'other' },
        { name: 'Producto 2', quantity: 1, unit_price: '2.00', category: 'supplies' },
        // El precio a null se deja para que el usuario lo complete al revisar
        { name: 'Ilegible', quantity: 1, unit_price: null, category: 'supplies' },
      ],
    });
  });

  // Auditoría (Fase 5, B16): antes se quitaba todo lo que no fuera una cifra y "-0.50" (un
  // descuento) pasaba a ser 0.50 €, y "1e5" a 15 €. Lo que no es un precio se deja a null para que
  // el usuario lo complete al revisar
  describe('cómo se lee el precio que devuelve Gemini', () => {
    async function precioLeido(unit_price: unknown) {
      respuestaDeGemini({
        comercio: 'Mercadona',
        items: [{ name: 'Producto', quantity: 1, unit_price, category: 'supplies' }],
      });
      const { items } = await crearServicio().escanearTicket(crearImagen());
      return items[0].unit_price;
    }

    it.each([
      ['12,50 €', '12.50'],
      ['12,50 EUR', '12.50'],
      ['1.234,56', '1234.56'],
      ['1,234.56', '1234.56'],
      ['1.459', '1.46'],
      [12.5, '12.50'],
    ])('«%s» es %s', async (texto, esperado) => {
      expect(await precioLeido(texto)).toBe(esperado);
    });

    it.each([
      ['un descuento con signo delante', '-0.50'],
      ['un descuento con signo detrás', '0.50-'],
      ['un menos tipográfico', '−0,50'],
      ['un importe entre paréntesis', '(0.50)'],
      ['un exponente', '1e5'],
      ['dos decimales distintos mal puestos', '1,2.3,4'],
      ['un texto sin cifras', 'gratis'],
      ['por encima de 99.999,99 € por unidad', '1.234.567'],
    ])('%s («%s») no es un precio: null', async (_caso, texto) => {
      expect(await precioLeido(texto)).toBeNull();
    });
  });

  it('aplica los mismos límites que POST /transactions/from-receipt', async () => {
    respuestaDeGemini({
      comercio: 'Ferretería',
      items: [
        { name: 'Justo en el límite', quantity: 999, unit_price: '99999.99', category: 'maintenance' },
        // Por encima del precio máximo: se deja a null para que el usuario lo corrija
        { name: 'Precio desorbitado', quantity: 1, unit_price: '999999999', category: 'other' },
        // Redondeado sería 100000.00, que ya supera el máximo
        { name: 'Casi el límite', quantity: 1, unit_price: '99999.999', category: 'other' },
        { name: 'Cantidad desorbitada', quantity: 1000, unit_price: '1.00', category: 'supplies' },
      ],
    });

    const { items } = await crearServicio().escanearTicket(crearImagen());

    expect(items.map(({ quantity, unit_price }) => ({ quantity, unit_price }))).toEqual([
      { quantity: 999, unit_price: '99999.99' },
      { quantity: 1, unit_price: null },
      { quantity: 1, unit_price: null },
      { quantity: 1, unit_price: '1.00' },
    ]);
  });

  it('devuelve como mucho 100 productos', async () => {
    const lineas = Array.from({ length: 150 }, (_, i) => ({
      name: `Producto ${i}`,
      quantity: 1,
      unit_price: '1.00',
      category: 'supplies',
    }));
    respuestaDeGemini({ comercio: 'Bar', items: lineas });

    const { items } = await crearServicio().escanearTicket(crearImagen());

    expect(items).toHaveLength(100);
  });

  it('rechaza tickets sin productos legibles', async () => {
    respuestaDeGemini({
      comercio: 'Bar',
      items: [{ name: ' ', quantity: 1, unit_price: null, category: 'other' }, 'basura'],
    });
    await expect(crearServicio().escanearTicket(crearImagen())).rejects.toMatchObject({
      status: 400,
      message: 'Ticket no legible. Introduce el gasto manualmente.',
    });

    respuestaDeGemini({ comercio: 'Bar' });
    await expect(crearServicio().escanearTicket(crearImagen())).rejects.toMatchObject({
      status: 400,
      message: 'Ticket no legible. Introduce el gasto manualmente.',
    });
  });

  it('rechaza la petición si no hay imagen o no es un formato admitido', async () => {
    const servicio = crearServicio();

    await expect(servicio.escanearTicket(undefined)).rejects.toThrow(BadRequestException);
    await expect(servicio.escanearTicket(crearImagen('application/pdf'))).rejects.toThrow(
      BadRequestException,
    );
    expect(generateContent).not.toHaveBeenCalled();
  });

  it('avisa de que el escáner no está configurado si falta GEMINI_API_KEY', async () => {
    await expect(crearServicio(null).escanearTicket(crearImagen())).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('devuelve 503 si Gemini rechaza la clave por no ser válida', async () => {
    generateContent.mockRejectedValue(
      new ApiError({ message: 'API key not valid. Please pass a valid API key.', status: 400 }),
    );

    await expect(crearServicio('tu_clave').escanearTicket(crearImagen())).rejects.toMatchObject({
      status: 503,
      message: 'El escáner de tickets no está disponible ahora mismo',
    });
  });

  it('devuelve 503 si la clave está bloqueada o sin permisos (401/403)', async () => {
    generateContent.mockRejectedValue(new ApiError({ message: 'permission denied', status: 403 }));

    await expect(crearServicio().escanearTicket(crearImagen())).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('un 400 que no es de la clave sigue siendo 502', async () => {
    generateContent.mockRejectedValue(new ApiError({ message: 'Invalid image', status: 400 }));

    await expect(crearServicio().escanearTicket(crearImagen())).rejects.toThrow(
      BadGatewayException,
    );
  });

  it('devuelve 429 cuando se agota el límite gratuito de Gemini', async () => {
    generateContent.mockRejectedValue(new ApiError({ message: 'quota', status: 429 }));

    await expect(crearServicio().escanearTicket(crearImagen())).rejects.toMatchObject({
      status: 429,
    });
    await expect(crearServicio().escanearTicket(crearImagen())).rejects.toThrow(HttpException);
  });

  it('devuelve 502 si Gemini falla o responde algo que no es JSON', async () => {
    // Falla el modelo principal y también el de reserva
    generateContent.mockRejectedValue(new Error('network'));
    await expect(crearServicio().escanearTicket(crearImagen())).rejects.toThrow(
      BadGatewayException,
    );

    generateContent.mockReset();
    generateContent.mockResolvedValueOnce({ text: 'no soy json' });
    await expect(crearServicio().escanearTicket(crearImagen())).rejects.toThrow(
      BadGatewayException,
    );
  });
});
