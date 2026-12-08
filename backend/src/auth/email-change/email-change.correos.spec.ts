import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MailService } from '../../mail/mail.service';

const sendMail = jest.fn(async () => ({ messageId: 'id-de-prueba' }));
jest.mock('nodemailer', () => ({
  createTransport: jest.fn(() => ({ sendMail, verify: jest.fn(async () => true) })),
}));

// Los dos correos del cambio de correo, con el MailService de verdad (solo nodemailer es falso):
// el enlace que llega a la dirección nueva y el aviso que llega a la antigua, con su enlace
// "No he sido yo" para deshacerlo.

const ENLACE = `http://api.jomis.test/auth/confirm-email-change?token=${'0123456789abcdef'.repeat(4)}`;
const NUEVO = 'nuevo@ejemplo.com';
const ANTIGUO = 'alex@ejemplo.com';

type Correo = { to: string; subject: string; html: string; text: string };

const crearServicio = (gmail: boolean) =>
  new MailService({
    get: (clave: string) =>
      gmail
        ? { GMAIL_USER: 'jomis.hogar@gmail.com', GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop' }[clave]
        : undefined,
  } as unknown as ConfigService);

const ultimoCorreo = () => (sendMail.mock.calls.at(-1) as unknown[])[0] as Correo;

// Todo lo que el servidor escribe en la consola mientras dura la acción (igual que en
// auth.verificacion-email.spec.ts)
async function salidaDeConsola(accion: () => Promise<unknown>, LoggerUsado: typeof Logger = Logger) {
  let salida = '';
  const capturar = (...trozos: unknown[]) => {
    salida += `${trozos.map(String).join(' ')}\n`;
    return true;
  };
  const espias = [
    jest.spyOn(process.stdout, 'write').mockImplementation(capturar),
    jest.spyOn(process.stderr, 'write').mockImplementation(capturar),
    ...(['log', 'warn', 'error', 'debug', 'info'] as const).map((m) =>
      jest.spyOn(console, m).mockImplementation(capturar),
    ),
    ...(['log', 'warn', 'error', 'debug', 'verbose', 'fatal'] as const).map((m) =>
      jest.spyOn(LoggerUsado.prototype, m).mockImplementation(capturar),
    ),
  ];
  try {
    await accion();
  } finally {
    espias.forEach((espia) => espia.mockRestore());
  }
  return salida;
}

beforeEach(() => {
  sendMail.mockClear();
});

describe('enlace de confirmación a la dirección nueva', () => {
  it('va a la dirección nueva con el asunto «Confirma tu nuevo correo en JOMIS»', async () => {
    await expect(crearServicio(true).sendEmailChangeLink(NUEVO, ENLACE)).resolves.toBe(true);

    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(ultimoCorreo().to).toBe(NUEVO);
    expect(ultimoCorreo().subject).toBe('Confirma tu nuevo correo en JOMIS');
  });

  it('el botón «Confirmar mi nuevo correo» lleva al enlace, y el texto plano también lo trae', async () => {
    await crearServicio(true).sendEmailChangeLink(NUEVO, ENLACE);

    const { html, text } = ultimoCorreo();
    const boton = html.indexOf(`href="${ENLACE}"`);
    expect(boton).toBeGreaterThan(-1);
    expect(html.indexOf('Confirmar mi nuevo correo', boton)).toBeGreaterThan(boton);
    expect(text).toContain(ENLACE);
  });

  it('dice que caduca en 24 horas, que hasta entonces no cambia nada y qué hacer si no lo ha pedido', async () => {
    await crearServicio(true).sendEmailChangeLink(NUEVO, ENLACE);

    for (const cuerpo of [ultimoCorreo().html, ultimoCorreo().text]) {
      expect(cuerpo).toContain('24 horas');
      expect(cuerpo).toContain('Hasta que lo pulses, tu cuenta sigue con el correo de antes');
      expect(cuerpo).toContain('Si no has pedido este cambio, ignora este email');
    }
  });

  it('si Gmail falla, devuelve false y no lanza', async () => {
    sendMail.mockRejectedValueOnce(Object.assign(new Error('caído'), { code: 'ETIMEDOUT' }) as never);
    const servicio = crearServicio(true);

    let resultado: boolean | undefined;
    await salidaDeConsola(async () => {
      resultado = await servicio.sendEmailChangeLink(NUEVO, ENLACE);
    });

    expect(resultado).toBe(false);
  });

  it('en desarrollo sin Gmail configurado, el enlace sale en la consola del backend', async () => {
    const servicio = crearServicio(false);

    const salida = await salidaDeConsola(() => servicio.sendEmailChangeLink(NUEVO, ENLACE));

    expect(sendMail).not.toHaveBeenCalled();
    expect(salida).toContain(ENLACE);
  });

  it('en producción sin Gmail, el enlace nunca sale en la consola', async () => {
    // MailService decide al cargarse si es entorno de desarrollo, así que se carga de nuevo
    const nodeEnv = process.env.NODE_ENV;
    let MailServiceProduccion!: typeof MailService;
    let LoggerProduccion!: typeof Logger;
    try {
      process.env.NODE_ENV = 'production';
      jest.isolateModules(() => {
        MailServiceProduccion = (
          jest.requireActual('../../mail/mail.service') as typeof import('../../mail/mail.service')
        ).MailService;
        LoggerProduccion = (jest.requireActual('@nestjs/common') as typeof import('@nestjs/common')).Logger;
      });
    } finally {
      process.env.NODE_ENV = nodeEnv;
    }
    const servicio = new MailServiceProduccion({ get: () => undefined } as unknown as ConfigService);

    const salida = await salidaDeConsola(() => servicio.sendEmailChangeLink(NUEVO, ENLACE), LoggerProduccion);

    expect(salida).not.toContain('token=');
    expect(salida).not.toContain(ENLACE);
  });
});

describe('aviso a la dirección antigua', () => {
  const DESHACER = `http://api.jomis.test/auth/revert-email-change?token=${'fedcba9876543210'.repeat(4)}`;

  it('va a la dirección antigua con el asunto «Se ha cambiado el correo de tu cuenta de JOMIS»', async () => {
    await expect(crearServicio(true).sendEmailChangedNotice(ANTIGUO, NUEVO, DESHACER)).resolves.toBe(true);

    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(ultimoCorreo().to).toBe(ANTIGUO);
    expect(ultimoCorreo().subject).toBe('Se ha cambiado el correo de tu cuenta de JOMIS');
  });

  it('el botón «No he sido yo: deshacer el cambio» lleva al enlace de deshacer, y el texto plano también', async () => {
    await crearServicio(true).sendEmailChangedNotice(ANTIGUO, NUEVO, DESHACER);

    const { html, text } = ultimoCorreo();
    const boton = html.indexOf(`href="${DESHACER}"`);
    expect(boton).toBeGreaterThan(-1);
    expect(html.indexOf('No he sido yo: deshacer el cambio', boton)).toBeGreaterThan(boton);
    expect(text).toContain(DESHACER);
  });

  it('el de deshacer es el ÚNICO enlace: así es fácil ver si alguien lo imita', async () => {
    await crearServicio(true).sendEmailChangedNotice(ANTIGUO, NUEVO, DESHACER);

    const { html, text } = ultimoCorreo();
    expect(html.match(/href=/gi)).toHaveLength(1);
    expect(html.match(/https?:\/\/[^\s"'<]+/gi)).toEqual([DESHACER]);
    expect(text.match(/https?:\/\/\S+/gi)).toEqual([DESHACER]);
  });

  it('explica qué pasa al deshacerlo: vuelve el correo, se cierran las sesiones, contraseña nueva, 7 días', async () => {
    await crearServicio(true).sendEmailChangedNotice(ANTIGUO, NUEVO, DESHACER);

    for (const cuerpo of [ultimoCorreo().html, ultimoCorreo().text]) {
      expect(cuerpo).toContain('Devolveremos tu correo');
      expect(cuerpo).toContain('cerraremos la sesión en todos los dispositivos');
      expect(cuerpo).toContain('«¿Has olvidado tu contraseña?»');
      expect(cuerpo).toContain('7 días');
    }
  });

  it('enseña la dirección nueva enmascarada y nunca entera', async () => {
    await crearServicio(true).sendEmailChangedNotice(ANTIGUO, NUEVO, DESHACER);

    for (const cuerpo of [ultimoCorreo().html, ultimoCorreo().text]) {
      expect(cuerpo).toContain('n••••@ejemplo.com');
      expect(cuerpo).not.toContain(NUEVO);
      expect(cuerpo).not.toContain('nuevo@');
    }
  });

  it('dice qué hacer en cada caso: si ha sido la persona y si no', async () => {
    await crearServicio(true).sendEmailChangedNotice(ANTIGUO, NUEVO, DESHACER);

    for (const cuerpo of [ultimoCorreo().html, ultimoCorreo().text]) {
      expect(cuerpo).toContain('Si has sido tú, no tienes que hacer nada');
      expect(cuerpo).toContain('Si no has sido tú, alguien conoce tu contraseña');
    }
  });

  it.each([
    ['a@x.com', 'a•@x.com'],
    ['ab@x.com', 'a•@x.com'],
    ['nombre.largo+etiqueta@dominio.es', `n${'•'.repeat(20)}@dominio.es`],
  ])('enmascara %p como %p', async (nuevo, enmascarado) => {
    await crearServicio(true).sendEmailChangedNotice(ANTIGUO, nuevo, DESHACER);

    expect(ultimoCorreo().text).toContain(enmascarado);
    if (nuevo.split('@')[0].length > 1) expect(ultimoCorreo().text).not.toContain(nuevo);
  });

  it('en desarrollo sin Gmail, el enlace de deshacer sale en la consola, pero ninguna de las dos direcciones', async () => {
    const servicio = crearServicio(false);

    const salida = await salidaDeConsola(() => servicio.sendEmailChangedNotice(ANTIGUO, NUEVO, DESHACER));

    expect(sendMail).not.toHaveBeenCalled();
    expect(salida).toContain(DESHACER);
    expect(salida).not.toContain(ANTIGUO);
    expect(salida).not.toContain(NUEVO);
  });

  it('en producción sin Gmail, el enlace de deshacer nunca sale en la consola', async () => {
    const nodeEnv = process.env.NODE_ENV;
    let MailServiceProduccion!: typeof MailService;
    let LoggerProduccion!: typeof Logger;
    try {
      process.env.NODE_ENV = 'production';
      jest.isolateModules(() => {
        MailServiceProduccion = (
          jest.requireActual('../../mail/mail.service') as typeof import('../../mail/mail.service')
        ).MailService;
        LoggerProduccion = (jest.requireActual('@nestjs/common') as typeof import('@nestjs/common')).Logger;
      });
    } finally {
      process.env.NODE_ENV = nodeEnv;
    }
    const servicio = new MailServiceProduccion({ get: () => undefined } as unknown as ConfigService);

    const salida = await salidaDeConsola(
      () => servicio.sendEmailChangedNotice(ANTIGUO, NUEVO, DESHACER),
      LoggerProduccion,
    );

    expect(salida).not.toContain('token=');
    expect(salida).not.toContain(DESHACER);
  });
});
