import {
  BadGatewayException,
  BadRequestException,
  GatewayTimeoutException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TransactionCategory } from '@prisma/client';
import { ApiError, GenerateContentResponse, GoogleGenAI, Type } from '@google/genai';
import { CATEGORIAS_DE_GASTO } from '../transactions/categorias';
import {
  MAX_CANTIDAD,
  MAX_PRECIO_UNIDAD,
  MAX_PRODUCTOS,
} from '../transactions/dto/create-receipt-transaction.dto';
import {
  leerTicketConOpenRouter,
  MODELOS_OPENROUTER_POR_DEFECTO,
  TIMEOUT_TOTAL_OPENROUTER_MS,
} from './openrouter';

// Formatos de imagen que acepta Gemini
export const TIPOS_DE_IMAGEN = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
];

export const PESO_MAXIMO_IMAGEN = 8 * 1024 * 1024; // 8 MB

// Mensajes que lee el usuario. Antes llegaban a la app en inglés; el detalle técnico (qué clave
// falta) va solo al registro
export const FALTA_LA_FOTO = 'Falta la foto del ticket';
export const FORMATO_NO_ADMITIDO = 'La foto tiene que ser JPG, PNG, WebP o HEIC';
export const FOTO_MUY_GRANDE = 'La foto pesa más de 8 MB';
export const LECTOR_NO_EXISTE = 'El lector de tickets elegido no existe';
export const ESCANER_NO_CONFIGURADO = 'El escáner de tickets no está disponible ahora mismo';

// Flash Lite: con la clave gratuita da 500 escaneos al día y 15 por minuto (Flash, solo 20 y 5).
// Si está saturado, sin cupo o no responde, se prueba el de reserva, que tiene su propio cupo de
// 500 al día y suele no estar saturado a la vez. GEMINI_MODEL y GEMINI_FALLBACK_MODEL los cambian
// (GEMINI_FALLBACK_MODEL vacío = sin modelo de reserva)
const MODELO_POR_DEFECTO = 'gemini-3.5-flash-lite';
const MODELO_DE_RESERVA_POR_DEFECTO = 'gemini-3.1-flash-lite';

// Cada intento con Gemini tiene como máximo GEMINI_TIMEOUT_MS, y entre todos los intentos
// GEMINI_TOTAL_TIMEOUT_MS: pasado ese tiempo se da Gemini por caído y la app pasa a OpenRouter.
// Con el de OpenRouter (35 s), en el peor caso el usuario espera alrededor de un minuto
const TIMEOUT_GEMINI_POR_DEFECTO_MS = 15_000;
const TIMEOUT_TOTAL_GEMINI_POR_DEFECTO_MS = 25_000;
// Si queda menos que esto, otro intento no llegaría a responder
const TIEMPO_MINIMO_POR_INTENTO_GEMINI_MS = 4_000;
// Un 503 «high demand» suele pasar en segundos: se espera un poco y se repite con el mismo modelo
const ESPERA_ANTES_DE_REPETIR_MS = 500;
// Cuántas veces se pide a cada modelo mientras esté saturado
const INTENTOS_POR_MODELO = 2;

// name, quantity y unit_price se llaman como en ReceiptItemDto para pasarlos tal cual.
// unit_price viene a null si no se ha podido leer: el usuario lo completa al revisar.
export interface ProductoEscaneado {
  name: string;
  quantity: number;
  unit_price: string | null;
  category: TransactionCategory;
}

// Lo que se devuelve a la app para rellenar la pantalla de revisión. No se guarda nada:
// el usuario elige qué productos comparte y corrige los datos antes de crear el gasto.
export interface TicketEscaneado {
  comercio: string | null;
  items: ProductoEscaneado[];
  // Qué lector ha leído el ticket: la app lo usa para avisar si ha sido el de respaldo
  provider: ProveedorDeLectura;
}

export const PROVEEDORES_DE_LECTURA = ['gemini', 'openrouter'] as const;
export type ProveedorDeLectura = (typeof PROVEEDORES_DE_LECTURA)[number];

const PROMPT = `Eres un lector de tickets de compra de un piso compartido.
Extrae de la imagen:
- comercio: nombre del comercio o empresa (null si no se lee).
- items: una entrada por cada línea de producto del ticket, con:
  - name: nombre del producto tal y como aparece, sin abreviaturas raras si se entienden.
  - quantity: número entero de unidades. Si el producto va al peso (kg, g), usa 1.
  - unit_price: precio de UNA unidad, con punto decimal y 2 decimales, p. ej. "1.25".
    Si va al peso, el importe total de esa línea. Si hay un descuento aplicado a ese
    producto, réstalo del precio. null si no se lee con seguridad.
  - category: utilities (luz, agua, gas, internet), maintenance (reparaciones, herramientas,
    bombillas, piezas), supplies (comida, bebida, limpieza, higiene, cosas de casa) u other.
No incluyas como productos el total, subtotales, impuestos, cambio ni formas de pago.
No inventes productos. Si la imagen no es un ticket, devuelve items vacío.`;

const ESQUEMA_RESPUESTA = {
  type: Type.OBJECT,
  properties: {
    comercio: { type: Type.STRING, nullable: true },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          quantity: { type: Type.INTEGER },
          unit_price: { type: Type.STRING, nullable: true },
          category: { type: Type.STRING, enum: CATEGORIAS_DE_GASTO },
        },
        required: ['name', 'quantity', 'unit_price', 'category'],
      },
    },
  },
  required: ['comercio', 'items'],
};

@Injectable()
export class ScannerService {
  private readonly logger = new Logger(ScannerService.name);
  private readonly gemini: GoogleGenAI | null;
  // El principal y, si lo hay, el de reserva
  private readonly modelosGemini: string[];
  private readonly timeoutGeminiMs: number;
  private readonly timeoutTotalGeminiMs: number;
  // Respaldo gratuito por si Gemini falla; sin clave no se usa
  private readonly claveOpenRouter: string | null;
  private readonly modelosOpenRouter: string[];
  private readonly timeoutOpenRouterMs: number;

  constructor(config: ConfigService) {
    // Sin clave la app arranca igual; solo falla el escaneo
    const clave = config.get<string>('GEMINI_API_KEY');
    this.gemini = clave ? new GoogleGenAI({ apiKey: clave }) : null;
    const principal = config.get<string>('GEMINI_MODEL')?.trim() || MODELO_POR_DEFECTO;
    const reserva = (
      config.get<string>('GEMINI_FALLBACK_MODEL') ?? MODELO_DE_RESERVA_POR_DEFECTO
    ).trim();
    this.modelosGemini = reserva && reserva !== principal ? [principal, reserva] : [principal];
    this.claveOpenRouter = config.get<string>('OPENROUTER_API_KEY') || null;
    const modelos = (config.get<string>('OPENROUTER_MODELS') ?? '')
      .split(',')
      .map((modelo) => modelo.trim())
      .filter(Boolean);
    this.modelosOpenRouter = modelos.length > 0 ? modelos : MODELOS_OPENROUTER_POR_DEFECTO;
    this.timeoutGeminiMs = leerMilisegundos(
      config.get<string>('GEMINI_TIMEOUT_MS'),
      TIMEOUT_GEMINI_POR_DEFECTO_MS,
    );
    this.timeoutTotalGeminiMs = leerMilisegundos(
      config.get<string>('GEMINI_TOTAL_TIMEOUT_MS'),
      TIMEOUT_TOTAL_GEMINI_POR_DEFECTO_MS,
    );
    this.timeoutOpenRouterMs = leerMilisegundos(
      config.get<string>('OPENROUTER_TIMEOUT_MS'),
      TIMEOUT_TOTAL_OPENROUTER_MS,
    );
  }

  // proveedor: con "gemini" o "openrouter" se usa solo ese lector y no hay respaldo automático
  // (así la app puede mostrar cada intento); sin él se prueba Gemini y, si falla, OpenRouter.
  async escanearTicket(
    imagen: Express.Multer.File | undefined,
    proveedor?: string,
  ): Promise<TicketEscaneado> {
    if (proveedor !== undefined && !esProveedor(proveedor)) {
      throw new BadRequestException(LECTOR_NO_EXISTE);
    }
    if (!imagen) {
      throw new BadRequestException(FALTA_LA_FOTO);
    }
    if (!TIPOS_DE_IMAGEN.includes(imagen.mimetype)) {
      throw new BadRequestException(FORMATO_NO_ADMITIDO);
    }
    if (!proveedor && !this.gemini && !this.claveOpenRouter) {
      this.logger.warn('Escáner sin configurar: faltan GEMINI_API_KEY y OPENROUTER_API_KEY');
      throw new ServiceUnavailableException(ESCANER_NO_CONFIGURADO);
    }

    this.logger.log(
      `Scanning ${imagen.mimetype} of ${(imagen.buffer.length / 1024).toFixed(0)} KB`,
    );
    const { texto, lector } = await this.leerImagen(imagen, proveedor);

    const { ticket, lineasLeidas } = normalizarRespuesta(texto, lector);
    if (ticket.items.length === 0) {
      throw new BadRequestException(
        'Ticket no legible. Introduce el gasto manualmente.',
      );
    }
    const sinPrecio = ticket.items.filter((producto) => producto.unit_price === null).length;
    this.logger.log(
      `Ticket read: ${ticket.items.length} products ` +
        `(${sinPrecio} without price, ${lineasLeidas - ticket.items.length} lines discarded)`,
    );
    return ticket;
  }

  // Sin proveedor: Gemini primero y, si falla y hay clave de OpenRouter, sus modelos gratuitos.
  // Con proveedor: solo ese lector. Devuelve el JSON del ticket como texto, sin normalizar.
  private async leerImagen(
    imagen: Express.Multer.File,
    pedido?: string,
  ): Promise<{ texto: string | undefined; lector: ProveedorDeLectura }> {
    if (pedido === 'gemini') {
      if (!this.gemini) {
        this.logger.warn('Escáner sin configurar: falta GEMINI_API_KEY');
        throw new ServiceUnavailableException(ESCANER_NO_CONFIGURADO);
      }
      return { texto: await this.leerConGemini(imagen), lector: 'gemini' };
    }

    if (pedido === 'openrouter' || !this.gemini) {
      if (!this.claveOpenRouter) {
        this.logger.warn('Escáner sin configurar: falta OPENROUTER_API_KEY');
        throw new ServiceUnavailableException(ESCANER_NO_CONFIGURADO);
      }
      try {
        return { texto: await this.leerConOpenRouter(imagen), lector: 'openrouter' };
      } catch (error) {
        this.logger.error(`OpenRouter error: ${String(error)}`);
        throw new BadGatewayException('El escáner de tickets no está disponible ahora. Inténtalo más tarde');
      }
    }

    try {
      return { texto: await this.leerConGemini(imagen), lector: 'gemini' };
    } catch (errorGemini) {
      if (!this.claveOpenRouter || !(errorGemini instanceof HttpException)) throw errorGemini;

      this.logger.warn('Gemini failed, falling back to OpenRouter');
      try {
        return { texto: await this.leerConOpenRouter(imagen), lector: 'openrouter' };
      } catch (errorOpenRouter) {
        // Al cliente le llega el error de Gemini, que es el principal
        this.logger.error(`OpenRouter fallback failed too: ${String(errorOpenRouter)}`);
        throw errorGemini;
      }
    }
  }

  private leerConOpenRouter(imagen: Express.Multer.File): Promise<string> {
    return leerTicketConOpenRouter({
      clave: this.claveOpenRouter as string,
      modelos: this.modelosOpenRouter,
      prompt: PROMPT,
      mimetype: imagen.mimetype,
      imagen: imagen.buffer,
      timeoutTotalMs: this.timeoutOpenRouterMs,
    });
  }

  // El modelo principal y, si está saturado, sin cupo, no existe o no responde, el de reserva.
  // Con un 503 (saturado) se repite con el mismo modelo tras una pausa corta. Todo dentro de
  // GEMINI_TOTAL_TIMEOUT_MS. Si no lee ninguno, el error del último intento
  private async leerConGemini(imagen: Express.Multer.File): Promise<string | undefined> {
    const limite = Date.now() + this.timeoutTotalGeminiMs;
    const intentos = this.modelosGemini.flatMap((modelo) =>
      Array<string>(INTENTOS_POR_MODELO).fill(modelo),
    );
    let ultimoError: unknown = new Error('No Gemini model configured');
    let modeloDescartado: string | null = null;

    for (const [indice, modelo] of intentos.entries()) {
      if (modelo === modeloDescartado) continue;
      const restante = limite - Date.now();
      // El primer intento se hace siempre; los siguientes, solo si queda tiempo para responder
      if (indice > 0 && restante < TIEMPO_MINIMO_POR_INTENTO_GEMINI_MS) {
        this.logger.warn('Gemini time budget used up, no more attempts');
        break;
      }
      // Mismo modelo que el intento anterior = estaba saturado
      if (intentos[indice - 1] === modelo) await esperar(ESPERA_ANTES_DE_REPETIR_MS);
      const timeoutMs = indice === 0 ? this.timeoutGeminiMs : Math.min(this.timeoutGeminiMs, restante);
      try {
        return await this.pedirAGemini(imagen, modelo, timeoutMs);
      } catch (error) {
        ultimoError = error;
        // La clave no vale para ningún modelo
        if (esClaveInvalida(error)) break;
        if (esSaturado(error)) continue;
        // Sin respuesta, sin cupo (429), un modelo que ya no existe (404) o un fallo de red: el
        // de reserva
        if (esTiempoAgotado(error) || !(error instanceof ApiError) || [404, 429].includes(error.status)) {
          modeloDescartado = modelo;
          continue;
        }
        // Otro 4xx es la foto: otro modelo diría lo mismo
        break;
      }
    }
    throw errorParaElCliente(ultimoError);
  }

  // Una petición a un modelo de Gemini. Lanza el error del SDK tal cual: leerConGemini decide si
  // se repite, se prueba el de reserva o se para
  private async pedirAGemini(
    imagen: Express.Multer.File,
    modelo: string,
    timeoutMs: number,
  ): Promise<string | undefined> {
    const gemini = this.gemini as GoogleGenAI;
    const inicio = Date.now();
    const segundos = () => ((Date.now() - inicio) / 1000).toFixed(1);
    this.logger.log(`Reading with Gemini (${modelo})`);
    // Con fotos difíciles Gemini puede tardar mucho: así el log muestra que sigue esperando
    const aviso = setInterval(
      () => this.logger.log(`Still waiting for Gemini... ${segundos()} s`),
      10_000,
    );

    let respuesta: GenerateContentResponse;
    try {
      respuesta = await gemini.models.generateContent({
        model: modelo,
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: imagen.mimetype,
                  data: imagen.buffer.toString('base64'),
                },
              },
              { text: PROMPT },
            ],
          },
        ],
        config: {
          responseMimeType: 'application/json',
          responseSchema: ESQUEMA_RESPUESTA,
          abortSignal: AbortSignal.timeout(timeoutMs),
        },
      });
    } catch (error) {
      // Al cliente solo le llega un mensaje genérico; el error real queda en el log
      this.logger.error(`Gemini (${modelo}) error after ${segundos()} s: ${String(error)}`);
      throw error;
    } finally {
      clearInterval(aviso);
    }

    // thinking = tokens que Gemini gasta "pensando" antes de responder; suele ser lo que más tarda
    const uso = respuesta.usageMetadata;
    this.logger.log(
      `Gemini (${modelo}) answered in ${segundos()} s ` +
        `(finish: ${respuesta.candidates?.[0]?.finishReason ?? 'unknown'}, ` +
        `tokens: prompt ${uso?.promptTokenCount ?? '?'}, ` +
        `thinking ${uso?.thoughtsTokenCount ?? 0}, output ${uso?.candidatesTokenCount ?? '?'})`,
    );
    // Solo el tamaño: el texto es el ticket de alguien (qué compra, dónde, a veces su nombre o su
    // tarjeta) y no debe acabar en los logs del servidor
    this.logger.debug(`Gemini raw response: ${(respuesta.text ?? '').length} caracteres`);
    return respuesta.text;
  }
}

// Lo que le llega al cliente cuando no ha leído ningún modelo de Gemini (el error real ya está en
// el registro)
function errorParaElCliente(error: unknown): HttpException {
  // El error real (clave no válida) ya está en el registro
  if (esClaveInvalida(error)) return new ServiceUnavailableException(ESCANER_NO_CONFIGURADO);
  // El SDK corta la petición con un AbortError cuando se agota el tiempo
  if (esTiempoAgotado(error)) {
    return new GatewayTimeoutException('El escáner de tickets ha tardado demasiado. Inténtalo otra vez');
  }
  // 429 = se ha agotado el límite gratuito de Gemini
  if (error instanceof ApiError && error.status === 429) {
    return new HttpException(
      'El escáner de tickets ha llegado a su límite por ahora. Inténtalo más tarde',
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
  return new BadGatewayException('El escáner de tickets no está disponible ahora. Inténtalo más tarde');
}

// 503 «This model is currently experiencing high demand» o un 500 de Google: suele pasar en segundos
function esSaturado(error: unknown): boolean {
  return error instanceof ApiError && error.status >= 500;
}

const esperar = (ms: number) => new Promise((resolver) => setTimeout(resolver, ms));

// Milisegundos de una variable de entorno; si falta o no es un número válido, el valor por defecto
function leerMilisegundos(valor: string | undefined, porDefecto: number): number {
  const numero = Number(valor);
  return valor && Number.isFinite(numero) && numero > 0 ? numero : porDefecto;
}

// Se mira el nombre y no instanceof Error: un DOMException de otro entorno (p. ej. el de los tests)
// no hereda del Error de este
function esTiempoAgotado(error: unknown): boolean {
  const nombre = (error as { name?: unknown } | null)?.name;
  return nombre === 'AbortError' || nombre === 'TimeoutError';
}

function esProveedor(valor: string): valor is ProveedorDeLectura {
  return (PROVEEDORES_DE_LECTURA as readonly string[]).includes(valor);
}

// Una clave mal copiada llega como 400 "API key not valid" (API_KEY_INVALID);
// una clave bloqueada o restringida, como 401/403
function esClaveInvalida(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  if (error.status === 401 || error.status === 403) return true;
  return error.status === 400 && /API_KEY_INVALID|API key not valid/i.test(error.message);
}

// Gemini respeta el esquema casi siempre, pero no se confía en ello:
// lo que no tenga el formato que exige ReceiptItemDto se corrige o se deja a null
// lineasLeidas = cuántas líneas devolvió Gemini antes de descartar las que no sirven (para el log)
function normalizarRespuesta(
  texto: string | undefined,
  lector: ProveedorDeLectura,
): {
  ticket: TicketEscaneado;
  lineasLeidas: number;
} {
  let datos: unknown;
  try {
    datos = JSON.parse(texto ?? '');
  } catch {
    datos = undefined;
  }
  // Un JSON válido que no es un objeto («null», un número, una lista) tampoco es un ticket: con
  // null, leer datos.items daba 500 en vez de 502 (auditoría del 16-12)
  if (typeof datos !== 'object' || datos === null || Array.isArray(datos)) {
    throw new BadGatewayException('No se ha podido leer el ticket. Inténtalo otra vez o apúntalo a mano');
  }
  const ticket = datos as Record<string, unknown>;

  const productos = Array.isArray(ticket.items) ? ticket.items : [];
  return {
    ticket: {
      comercio: normalizarTexto(ticket.comercio),
      provider: lector,
      items: productos
        .filter((producto): producto is Record<string, unknown> =>
          typeof producto === 'object' && producto !== null,
        )
        .map(normalizarProducto)
        // Una línea sin nombre ni precio no aporta nada al usuario
        .filter((producto): producto is ProductoEscaneado => producto !== null)
        // Los mismos límites que acepta POST /transactions/from-receipt
        .slice(0, MAX_PRODUCTOS),
    },
    lineasLeidas: productos.length,
  };
}

function normalizarProducto(
  producto: Record<string, unknown>,
  indice: number,
): ProductoEscaneado | null {
  const nombre = normalizarTexto(producto.name);
  const precio = normalizarImporte(producto.unit_price);
  if (!nombre && !precio) return null;

  const cantidad = producto.quantity;
  const categoria = producto.category as TransactionCategory;
  return {
    name: nombre ?? `Producto ${indice + 1}`,
    quantity:
      Number.isInteger(cantidad) && (cantidad as number) >= 1 && (cantidad as number) <= MAX_CANTIDAD
        ? (cantidad as number)
        : 1,
    unit_price: precio,
    category: CATEGORIAS_DE_GASTO.includes(categoria) ? categoria : TransactionCategory.other,
  };
}

function normalizarTexto(valor: unknown): string | null {
  if (typeof valor !== 'string') return null;
  const limpio = valor.trim();
  return limpio ? limpio.slice(0, 100) : null;
}

// Acepta "12.5", "12,50 €", "1.234,56", "1,234.56" o 12.5 y devuelve "12.50"; null si no es un
// importe válido o supera MAX_PRECIO_UNIDAD (el usuario lo corrige al revisar)
function normalizarImporte(valor: unknown): string | null {
  let numero: number;
  if (typeof valor === 'number') {
    numero = valor;
  } else if (typeof valor === 'string') {
    numero = leerImporte(valor);
  } else {
    return null;
  }
  if (!Number.isFinite(numero) || numero <= 0) return null;
  // Se compara ya redondeado: 99999.999 sería "100000.00"
  const importe = numero.toFixed(2);
  return Number(importe) > Number(MAX_PRECIO_UNIDAD) ? null : importe;
}

// Un signo (descuento: "-0.50", "0.50-", "−0,50"), unos paréntesis ("(0.50)") o un exponente
// ("1e5") no son un precio: NaN, y el usuario lo completa al revisar. Antes se quitaban los
// caracteres que no eran cifras y "-0.50" pasaba a "0.50" y "1e5" a "15.00"
function leerImporte(texto: string): number {
  if (/[-−+()]/.test(texto) || /\d\s*e\s*\d/i.test(texto)) return NaN;

  // Solo cifras y separadores: fuera "€", "EUR" y espacios
  const cifras = texto.replace(/[^\d.,]/g, '');
  const ultimoPunto = cifras.lastIndexOf('.');
  const ultimaComa = cifras.lastIndexOf(',');

  if (ultimoPunto >= 0 && ultimaComa >= 0) {
    // Con los dos, el último es el decimal y el otro separa miles: "1.234,56" y "1,234.56"
    const decimal = ultimoPunto > ultimaComa ? '.' : ',';
    const miles = decimal === '.' ? ',' : '.';
    const partes = cifras.split(decimal);
    if (partes.length !== 2) return NaN;
    return Number(`${partes[0].split(miles).join('')}.${partes[1]}`);
  }

  const separador = ultimoPunto >= 0 ? '.' : ultimaComa >= 0 ? ',' : null;
  if (!separador) return Number(cifras);
  const partes = cifras.split(separador);
  // Uno solo es el decimal ("12,50", "1.459" al litro); repetido solo puede separar miles
  return partes.length === 2
    ? Number(`${partes[0]}.${partes[1]}`)
    : Number(partes.join(''));
}
