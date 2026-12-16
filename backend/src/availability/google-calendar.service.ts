import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { localEnd } from './availability.service';
import { asegurarRangoDeCalendario } from './calendar-range';

// PA-1703.05: lo que lee el usuario cuando Google falla al sincronizar (token caducado o
// retirado, Google caído, tiempo agotado o sin red)
export const AVISO_GOOGLE =
  'No se ha podido sincronizar con Google Calendar en este momento; revisa tu conexión o el permiso de calendario';

// Lo que lee el usuario si Google Calendar no está configurado en el servidor
export const GOOGLE_NO_DISPONIBLE = 'Google Calendar no está disponible ahora mismo';

// Una respuesta de error de Google: su código HTTP y el error que da (sin tokens)
class GoogleRequestError extends Error {
  constructor(readonly status: number, readonly detail: string) {
    super(`Google respondió ${status}: ${detail}`);
  }
}

type GoogleEvent = { id?: string; calendarId?: string; summary?: string; start?: { date?: string; dateTime?: string }; end?: { date?: string; dateTime?: string } };
type OAuthState = { userId: string; expires: number; callbackUri: string; challenge: string };
// Lo que lleva cifrado el código que vuelve a la app tras dar permiso en Google: de quién empezó
// la conexión, el refresh token, el sha256 del nonce que recibió la app y la caducidad
type CalendarCode = { u: string; t: string; c: string; e: number };
const CALENDAR_CODE_MINUTES = 5;
export const CALENDAR_CODE_INVALID = 'La conexión con Google Calendar ha caducado. Vuelve a intentarlo';
export const CALENDAR_CODE_OTHER_USER = 'Esta conexión con Google Calendar la empezó otra cuenta';

@Injectable()
export class GoogleCalendarService {
  private readonly logger = new Logger(GoogleCalendarService.name);

  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService) {}

  isConfigured() {
    return Boolean(this.config.get('GOOGLE_CLIENT_ID') && this.config.get('GOOGLE_CLIENT_SECRET') && this.config.get('GOOGLE_REDIRECT_URI') && this.config.get('GOOGLE_TOKEN_ENCRYPTION_KEY'));
  }

  status(userId: string) {
    return this.prisma.googleCalendarConnection.findUnique({ where: { user_id: userId }, select: { connected_at: true } })
      .then((connection) => ({ configured: this.isConfigured(), connected: Boolean(connection), connected_at: connection?.connected_at ?? null }));
  }

  // Devuelve también un nonce que la app guarda: al volver de Google lo manda junto al código para
  // terminar la conexión (finishConnection). El token solo se guarda en la cuenta que tiene la
  // sesión abierta, y solo si esa misma app empezó la conexión
  authorizationUrl(userId: string, origin?: string) {
    this.requireConfig();
    const nonce = randomBytes(32).toString('hex');
    const state = this.signState(userId, this.resolveCallbackUri(origin), this.hash(nonce));
    const params = new URLSearchParams({
      client_id: this.config.getOrThrow('GOOGLE_CLIENT_ID'),
      redirect_uri: this.config.getOrThrow('GOOGLE_REDIRECT_URI'),
      response_type: 'code',
      scope: 'https://www.googleapis.com/auth/calendar.readonly',
      access_type: 'offline',
      prompt: 'consent',
      state,
    });
    return { url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`, nonce };
  }

  // El callback de Google no tiene sesión: aquí no se guarda nada. Se canjea el código de Google y
  // el refresh token vuelve cifrado a la app, que con su sesión llama a finishConnection. Si un
  // atacante manda su enlace de conexión a otra persona, el código vuelve al navegador de esa
  // persona, su sesión no es la del atacante y no se guarda nada
  async completeAuthorization(code: string, state: string) {
    this.requireConfig();
    const { userId, callbackUri, challenge } = this.verifyState(state);
    const body = new URLSearchParams({
      code,
      client_id: this.config.getOrThrow('GOOGLE_CLIENT_ID'),
      client_secret: this.config.getOrThrow('GOOGLE_CLIENT_SECRET'),
      redirect_uri: this.config.getOrThrow('GOOGLE_REDIRECT_URI'),
      grant_type: 'authorization_code',
    });
    const response = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body, signal: AbortSignal.timeout(15_000) });
    const token = await response.json() as { refresh_token?: string; error?: string };
    if (!response.ok || !token.refresh_token) throw new BadRequestException('Google no ha dado acceso al calendario. Vuelve a conectarlo');
    const calendarCode: CalendarCode = {
      u: userId,
      t: token.refresh_token,
      c: challenge,
      e: Date.now() + CALENDAR_CODE_MINUTES * 60_000,
    };
    return { callbackUri, calendarCode: this.encrypt(JSON.stringify(calendarCode)) };
  }

  // POST /availability/google/complete: la app, con su sesión, termina la conexión
  async finishConnection(userId: string, calendarCode: string, nonce: string) {
    this.requireConfig();
    let data: CalendarCode;
    try {
      data = JSON.parse(this.decrypt(calendarCode)) as CalendarCode;
    } catch {
      throw new BadRequestException(CALENDAR_CODE_INVALID);
    }
    if (!data?.u || !data.t || !data.c || !(data.e > Date.now()) || !this.sameText(this.hash(nonce), data.c)) {
      throw new BadRequestException(CALENDAR_CODE_INVALID);
    }
    if (data.u !== userId) throw new ForbiddenException(CALENDAR_CODE_OTHER_USER);
    await this.prisma.googleCalendarConnection.upsert({
      where: { user_id: userId },
      create: { user_id: userId, refresh_token: this.encrypt(data.t) },
      update: { refresh_token: this.encrypt(data.t), connected_at: new Date() },
    });
    return { connected: true };
  }

  // A dónde vuelve el navegador tras Google. Un state caducado pero bien firmado sigue diciendo qué
  // app empezó la conexión. Sin un state firmado (falta o está manipulado) no se sabe: se vuelve a
  // la app móvil, la de por defecto, con connected=0. Antes, un callback sin state daba un 500
  callbackUriFromState(state: unknown) {
    try {
      const { callbackUri } = this.readSignedState(state);
      if (callbackUri) return callbackUri;
    } catch {
      // se usa la de por defecto
    }
    return this.resolveCallbackUri();
  }

  async disconnect(userId: string) {
    const connection = await this.prisma.googleCalendarConnection.findUnique({ where: { user_id: userId } });
    if (connection) {
      // Desconectar siempre borra la conexión de aquí, aunque Google no responda o rechace la
      // revocación (token ya caducado o revocado desde la cuenta de Google). Antes, un fallo de
      // red daba 500 y la cuenta se quedaba conectada
      try {
        const token = this.decrypt(connection.refresh_token);
        // Con tiempo máximo, como las demás llamadas a Google: sin él, si Google no respondía la
        // petición se quedaba colgada. El token va en el cuerpo y no en la URL, que acaba en logs
        const res = await fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token }), signal: AbortSignal.timeout(15_000) });
        if (!res.ok) this.logger.warn(`Google Calendar disconnect: revoke answered ${res.status}; connection removed anyway`);
      } catch (error) {
        this.logger.warn(`Google Calendar disconnect: revoke failed (${error instanceof Error ? error.name : 'unknown'}); connection removed anyway`);
      }
    }
    return this.forgetConnection(userId);
  }

  // Drops the stored token and its synced busy blocks without contacting Google.
  private async forgetConnection(userId: string) {
    await this.prisma.$transaction([
      this.prisma.googleCalendarConnection.deleteMany({ where: { user_id: userId } }),
      this.prisma.googleBusyBlock.deleteMany({ where: { user_id: userId } }),
    ]);
    return { connected: false };
  }

  async sync(userId: string, from: string, to: string) {
    asegurarRangoDeCalendario(from, to);
    const connection = await this.prisma.googleCalendarConnection.findUnique({ where: { user_id: userId } });
    if (!connection) return { blocks: [] };
    try {
      return await this.syncFromGoogle(userId, this.decrypt(connection.refresh_token), from, to);
    } catch (error) {
      // Google rejected the refresh token (revoked, or expired: tokens of an OAuth
      // app in "Testing" mode only last 7 days). Retrying can never succeed, so
      // drop the connection and let the client show Google as disconnected.
      if (error instanceof GoogleRequestError && error.detail === 'invalid_grant') {
        this.logger.warn('Google Calendar sync: refresh token revoked or expired (invalid_grant); connection removed');
        await this.forgetConnection(userId);
        return { blocks: [], connected: false };
      }
      // Cualquier otro fallo de Google o de la red: se registra el motivo (sin tokens) y el
      // usuario recibe un aviso comprensible. Lo ya guardado no se toca (PA-1703.05)
      this.logger.warn(`Google Calendar sync failed: ${this.failureReason(error)}`);
      throw new ServiceUnavailableException(AVISO_GOOGLE);
    }
  }

  // El motivo de un fallo para el registro: el código y el error de Google, o el tipo de fallo
  // de red. Nunca el token: no va ni en la URL ni en el mensaje de ninguno de estos errores
  private failureReason(error: unknown) {
    if (error instanceof GoogleRequestError) return error.message;
    // Con nombre y mensaje, aunque no herede de Error: el tiempo agotado de AbortSignal.timeout
    // llega como DOMException (TimeoutError)
    if (error && typeof error === 'object' && 'message' in error) {
      const { name, message } = error as { name?: unknown; message?: unknown };
      return `${typeof name === 'string' ? name : 'Error'}: ${String(message)}`;
    }
    return 'unknown error';
  }

  private async syncFromGoogle(userId: string, refreshToken: string, from: string, to: string) {
    const accessToken = await this.accessToken(refreshToken);
    const rangeStart = new Date(`${from}T00:00:00.000Z`);
    const rangeEnd = new Date(`${to}T00:00:00.000Z`);
    const apiStart = new Date(rangeStart);
    apiStart.setUTCDate(apiStart.getUTCDate() - 1);
    const apiEnd = new Date(rangeEnd);
    apiEnd.setUTCDate(apiEnd.getUTCDate() + 1);
    const start = apiStart.toISOString();
    const end = apiEnd.toISOString();
    const calendarIds = await this.listCalendarIds(accessToken);
    const events: GoogleEvent[] = [];
    for (const calendarId of calendarIds) {
      let pageToken: string | undefined;
      do {
        const params = new URLSearchParams({ timeMin: start, timeMax: end, singleEvents: 'true', orderBy: 'startTime', maxResults: '2500' });
        if (pageToken) params.set('pageToken', pageToken);
        const response = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?${params}`, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(15_000) });
        const data = await response.json() as { items?: GoogleEvent[]; nextPageToken?: string; error?: { message?: string } };
        if (!response.ok) throw new GoogleRequestError(response.status, data.error?.message ?? 'Could not read Google Calendar');
        events.push(...(data.items ?? []).map((event) => ({ ...event, calendarId })));
        pageToken = data.nextPageToken;
      } while (pageToken);
    }

    // Los eventos se recortan al rango pedido ANTES de partirlos en días: un evento de años (o uno
    // malicioso en un calendario compartido) se expandía día a día entero y solo después se
    // filtraba, y podía tener el servidor ocupado. Los días fuera del rango se descartan igual abajo
    const blocks = events.flatMap((event) => {
      if (!event.id || !event.start || !event.end) return [];
      // Expand all-day events to one calendar block for each occupied date.
      if (!event.start.dateTime || !event.end.dateTime) {
        if (!event.start.date || !event.end.date) return [];
        const blocks = [];
        const day = new Date(Math.max(new Date(`${event.start.date}T00:00:00.000Z`).getTime(), rangeStart.getTime()));
        const lastDay = new Date(Math.min(new Date(`${event.end.date}T00:00:00.000Z`).getTime(), rangeEnd.getTime()));
        while (day < lastDay) {
          const date = day.toISOString().slice(0, 10);
          const begin = new Date(`${date}T00:00:00.000Z`);
          const finish = new Date(begin.getTime() + 24 * 60 * 60_000);
          blocks.push({ id: createHash('sha256').update(`${userId}:${event.calendarId}:${event.id}:${date}`).digest('hex'), user_id: userId, event_date: begin, start_at: begin, end_at: finish, title: event.summary?.trim() || null });
          day.setUTCDate(day.getUTCDate() + 1);
        }
        return blocks;
      }
      const begin = new Date(event.start.dateTime);
      const finish = new Date(event.end.dateTime);
      if (!Number.isFinite(begin.getTime()) || !Number.isFinite(finish.getTime()) || finish <= begin) return [];
      const timedBlocks = [];
      // Con un día de margen (apiStart, apiEnd): los cortes siguen cayendo a medianoche local
      let segmentStart = new Date(Math.max(begin.getTime(), apiStart.getTime()));
      const segmentsEnd = new Date(Math.min(finish.getTime(), apiEnd.getTime()));
      while (segmentStart < segmentsEnd) {
        const date = this.localDate(segmentStart);
        const nextDate = new Date(`${date}T00:00:00.000Z`);
        nextDate.setUTCDate(nextDate.getUTCDate() + 1);
        const dayEnd = this.localDateStart(nextDate.toISOString().slice(0, 10));
        const segmentEnd = new Date(Math.min(segmentsEnd.getTime(), dayEnd.getTime()));
        timedBlocks.push({
          id: createHash('sha256').update(`${userId}:${event.calendarId}:${event.id}:${date}`).digest('hex'),
          user_id: userId,
          event_date: new Date(`${date}T00:00:00.000Z`),
          start_at: segmentStart,
          end_at: segmentEnd,
          title: event.summary?.trim() || null,
        });
        segmentStart = segmentEnd;
      }
      return timedBlocks;
    }).filter((block) => block.event_date >= rangeStart && block.event_date < rangeEnd);
    // Google can return duplicate event rows, and the client may request a sync
    // for the same range from both calendar views at nearly the same time.
    // Keep one row per stable event key and let PostgreSQL ignore a concurrent
    // insert that already won the race.
    const uniqueBlocks = [...new Map(blocks.map((block) => [block.id, block])).values()];
    await this.prisma.$transaction([
      this.prisma.googleBusyBlock.deleteMany({ where: { user_id: userId, event_date: { gte: rangeStart, lt: rangeEnd } } }),
      ...(uniqueBlocks.length ? [this.prisma.googleBusyBlock.createMany({ data: uniqueBlocks, skipDuplicates: true })] : []),
    ]);
    return { blocks: uniqueBlocks.map(({ event_date, start_at, end_at }) => ({ date: event_date.toISOString().slice(0, 10), start: start_at, end: end_at, source: 'google' })) };
  }

  async getMyEvents(userId: string, from: string, to: string) {
    asegurarRangoDeCalendario(from, to);
    const connected = await this.prisma.googleCalendarConnection.findUnique({ where: { user_id: userId }, select: { user_id: true } });
    if (!connected) return { events: [] };
    const blocks = await this.prisma.googleBusyBlock.findMany({
      where: { user_id: userId, event_date: { gte: new Date(`${from}T00:00:00.000Z`), lt: new Date(`${to}T00:00:00.000Z`) } },
      orderBy: [{ event_date: 'asc' }, { start_at: 'asc' }],
      select: { id: true, event_date: true, start_at: true, end_at: true, title: true },
    });
    return { events: blocks.map((block) => ({
      id: block.id,
      date: block.event_date.toISOString().slice(0, 10),
      start: block.end_at.getTime() - block.start_at.getTime() >= 24 * 60 * 60_000 ? '00:00' : this.localTime(block.start_at),
      end: block.end_at.getTime() - block.start_at.getTime() >= 24 * 60 * 60_000 ? '24:00' : localEnd(this.localTime(block.end_at)),
      title: block.title || 'Ocupado',
    })) };
  }

  private async accessToken(refreshToken: string) {
    const body = new URLSearchParams({ client_id: this.config.getOrThrow('GOOGLE_CLIENT_ID'), client_secret: this.config.getOrThrow('GOOGLE_CLIENT_SECRET'), refresh_token: refreshToken, grant_type: 'refresh_token' });
    const response = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body, signal: AbortSignal.timeout(15_000) });
    const result = await response.json() as { access_token?: string; error?: string };
    if (!response.ok || !result.access_token) throw new GoogleRequestError(response.status, result.error ?? 'Google authorization expired; reconnect your calendar');
    return result.access_token;
  }

  private localDate(value: Date) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: this.config.get('CALENDAR_TIME_ZONE') ?? 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(value);
  }

  private localDateStart(date: string) {
    const [year, month, day] = date.split('-').map(Number);
    const target = Date.UTC(year, month - 1, day);
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: this.config.get('CALENDAR_TIME_ZONE') ?? 'Europe/Madrid',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    let instant = target;
    for (let attempt = 0; attempt < 3; attempt++) {
      const parts = Object.fromEntries(formatter.formatToParts(new Date(instant)).map((part) => [part.type, part.value]));
      const localAsUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
      const adjustment = target - localAsUtc;
      instant += adjustment;
      if (adjustment === 0) break;
    }
    return new Date(instant);
  }

  private localTime(value: Date) {
    return new Intl.DateTimeFormat('en-GB', { timeZone: this.config.get('CALENDAR_TIME_ZONE') ?? 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(value);
  }

  private requireConfig() {
    if (!this.isConfigured()) throw new ServiceUnavailableException(GOOGLE_NO_DISPONIBLE);
  }

  private async listCalendarIds(accessToken: string) {
    const calendarIds: string[] = [];
    let pageToken: string | undefined;
    do {
      const params = new URLSearchParams({ maxResults: '250' });
      if (pageToken) params.set('pageToken', pageToken);
      const response = await fetch(`https://www.googleapis.com/calendar/v3/users/me/calendarList?${params}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(15_000),
      });
      const data = await response.json() as { items?: { id?: string }[]; nextPageToken?: string; error?: { message?: string } };
      if (!response.ok) throw new GoogleRequestError(response.status, data.error?.message ?? 'Could not list Google calendars');
      calendarIds.push(...(data.items ?? []).flatMap((calendar) => calendar.id ? [calendar.id] : []));
      pageToken = data.nextPageToken;
    } while (pageToken);
    if (calendarIds.length === 0) throw new GoogleRequestError(200, 'Google did not return any accessible calendars');
    return [...new Set(calendarIds)];
  }

  private resolveCallbackUri(origin?: string) {
    if (origin) {
      // Una cabecera Origin que no es una URL («null» desde un iframe aislado o un archivo local)
      // daba 500 al leerla. No es localhost: se usa el retorno web configurado
      const frontendOrigin = URL.canParse(origin) ? new URL(origin) : null;
      const isLocalhost = frontendOrigin?.hostname === 'localhost' || frontendOrigin?.hostname === '127.0.0.1';
      if (frontendOrigin && process.env.NODE_ENV !== 'production' && isLocalhost && frontendOrigin.protocol === 'http:') {
        return new URL('/availability', frontendOrigin).toString();
      }

      const configuredWebCallback = this.config.get<string>('GOOGLE_WEB_CALLBACK_URI');
      if (configuredWebCallback) {
        const callback = new URL(configuredWebCallback);
        if (callback.protocol !== 'https:' && callback.protocol !== 'http:') {
          this.logger.warn('GOOGLE_WEB_CALLBACK_URI tiene que usar HTTP o HTTPS');
          throw new ServiceUnavailableException(GOOGLE_NO_DISPONIBLE);
        }
        return callback.toString();
      }

      throw new ServiceUnavailableException('Set GOOGLE_WEB_CALLBACK_URI for the web application');
    }

    return this.config.get<string>('GOOGLE_APP_CALLBACK_URI') ?? 'frontend://calendar/google-callback';
  }

  private signingKey() { return this.config.getOrThrow('GOOGLE_TOKEN_ENCRYPTION_KEY'); }
  private hash(value: string) { return createHash('sha256').update(value).digest('hex'); }
  private sameText(a: string, b: string) {
    const left = Buffer.from(a);
    const right = Buffer.from(b);
    return left.length === right.length && timingSafeEqual(left, right);
  }
  private signState(userId: string, callbackUri: string, challenge: string) {
    const payload = Buffer.from(JSON.stringify({ userId, expires: Date.now() + 10 * 60_000, nonce: randomBytes(16).toString('hex'), callbackUri, challenge })).toString('base64url');
    const signature = createHmac('sha256', this.signingKey()).update(payload).digest('base64url');
    return `${payload}.${signature}`;
  }
  private verifyState(state: unknown) {
    const data = this.readSignedState(state);
    if (data.expires < Date.now() || !data.userId || !data.callbackUri || !data.challenge) throw new BadRequestException('La conexión con Google ha caducado. Vuelve a intentarlo');
    return data;
  }
  // Comprueba la firma y lee el contenido, sin mirar si ha caducado
  private readSignedState(state: unknown): OAuthState {
    // ?state=a&state=b llega como array
    if (typeof state !== 'string') throw new BadRequestException('La conexión con Google no es válida. Vuelve a intentarlo');
    const [payload, signature] = state.split('.');
    if (!payload || !signature) throw new BadRequestException('La conexión con Google no es válida. Vuelve a intentarlo');
    const expected = createHmac('sha256', this.signingKey()).update(payload).digest();
    let received: Buffer;
    try { received = Buffer.from(signature, 'base64url'); } catch { throw new BadRequestException('La conexión con Google no es válida. Vuelve a intentarlo'); }
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) throw new BadRequestException('La conexión con Google no es válida. Vuelve a intentarlo');
    let data: OAuthState;
    try {
      data = JSON.parse(Buffer.from(payload, 'base64url').toString()) as OAuthState;
    } catch {
      throw new BadRequestException('La conexión con Google no es válida. Vuelve a intentarlo');
    }
    return data;
  }
  private encrypt(value: string) {
    const key = createHash('sha256').update(this.signingKey()).digest();
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString('base64url')).join('.');
  }
  private decrypt(value: string) {
    const [iv, tag, content] = value.split('.').map((part) => Buffer.from(part, 'base64url'));
    const key = createHash('sha256').update(this.signingKey()).digest();
    // La etiqueta tiene que medir los 16 bytes que da encrypt: sin authTagLength, Node acepta
    // también etiquetas recortadas (hasta 4 bytes), mucho más fáciles de falsificar
    const decipher = createDecipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
    if (!tag || tag.length !== 16) throw new Error('Invalid Google token authentication tag');
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(content), decipher.final()]).toString('utf8');
  }
}
