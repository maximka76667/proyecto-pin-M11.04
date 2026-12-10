import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';

// Envío de emails con una cuenta de Gmail por SMTP. Llega a cualquier dirección, sin dominio propio.
// Variables de entorno:
//   GMAIL_USER          la cuenta de Gmail que envía (p. ej. jomis.hogar@gmail.com)
//   GMAIL_APP_PASSWORD  contraseña de aplicación de esa cuenta (necesita la verificación en dos pasos);
//                       no es la contraseña normal de Gmail, que Google rechaza por SMTP
//   MAIL_FROM           opcional; por defecto "JOMIS <GMAIL_USER>"
// Sin GMAIL_USER o GMAIL_APP_PASSWORD, el código se escribe en la consola SOLO en desarrollo.
//
// Nunca lanza: devuelve false si no se pudo enviar. Quien lo llama lo hace sin esperar la
// respuesta, para que el tiempo de respuesta no delate si un email está registrado. La excepción
// es el aviso de cambio de correo, que se espera porque sin él el cambio se anula.

// Lista blanca, no lista negra: con NODE_ENV sin definir (lo habitual en un despliegue que
// no la configura) esto es false y el código nunca llega a los registros del servidor
const IS_DEV_ENV =
  process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test';

@Injectable()
export class MailService implements OnModuleInit {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: ReturnType<typeof createTransport> | null = null;
  private readonly from: string = '';

  constructor(config: ConfigService) {
    const user = config.get<string>('GMAIL_USER')?.trim();
    // Google muestra la contraseña de aplicación en grupos con espacios ("abcd efgh ijkl mnop")
    const pass = config.get<string>('GMAIL_APP_PASSWORD')?.replace(/\s+/g, '');
    if (!user || !pass) return;

    this.transporter = createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: { user, pass },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
    // Gmail sustituye el remitente por la cuenta que envía si no coinciden
    this.from = config.get<string>('MAIL_FROM')?.trim() || `JOMIS <${user}>`;
  }

  // Al arrancar se comprueba la cuenta, para que un usuario o contraseña mal puestos se vean
  // en la consola enseguida y no al pedir el primer código
  onModuleInit() {
    if (!this.transporter) {
      if (IS_DEV_ENV) {
        this.logger.warn('Falta GMAIL_USER o GMAIL_APP_PASSWORD: los códigos de recuperación saldrán en esta consola');
      } else {
        this.logger.error('Falta GMAIL_USER o GMAIL_APP_PASSWORD: no se enviarán los códigos de recuperación');
      }
      return;
    }
    void this.transporter
      .verify()
      .then(() => this.logger.log(`Gmail SMTP listo: los correos salen desde ${this.from}`))
      .catch((error: unknown) => this.logger.error(`No se puede enviar con Gmail: ${describeError(error)}`));
  }

  async sendPasswordResetCode(to: string, code: string, expiresInMinutes: number) {
    if (!this.transporter) {
      // El código solo se escribe en desarrollo: en cualquier otro entorno sería una
      // credencial en texto plano en los registros, suficiente para robar la cuenta
      if (IS_DEV_ENV) {
        this.logger.warn(`Gmail no está configurado. Código para ${to}: ${code}`);
      } else {
        this.logger.error('Gmail no está configurado: no se ha enviado el código de recuperación');
      }

      return false;
    }

    return this.send(
      to,
      'Tu código para restablecer la contraseña de JOMIS',
      resetText(code, expiresInMinutes),
      resetHtml(code, expiresInMinutes),
      'el código',
    );
  }

  async sendEmailVerification(to: string, link: string) {
    if (!this.transporter) {
      if (IS_DEV_ENV) {
        this.logger.warn(`Gmail no está configurado. Enlace de verificación para ${to}: ${link}`);
      } else {
        this.logger.error('Gmail no está configurado: no se ha enviado el enlace de verificación');
      }
      return false;
    }

    return this.send(
      to,
      'Confirma tu email en JOMIS',
      verificationText(link),
      verificationHtml(link),
      'el enlace de verificación',
    );
  }

  // Aviso de que la contraseña ha cambiado: si no ha sido la persona, es su señal de alarma.
  // No lleva ningún dato sensible ni enlaces, así que puede escribirse en los registros
  async sendPasswordChangedNotice(to: string, reason: 'cambio' | 'recuperación') {
    if (!this.transporter) {
      this.logger.warn(`Gmail no está configurado: no se ha avisado del ${reason} de contraseña`);
      return false;
    }

    return this.send(
      to,
      'Se ha cambiado la contraseña de tu cuenta de JOMIS',
      changedText(reason),
      changedHtml(reason),
      'el aviso de cambio de contraseña',
    );
  }

  // Enlace para confirmar el correo nuevo desde "Mi cuenta". Va a la dirección nueva: pulsarlo
  // demuestra que es de quien la ha escrito
  async sendEmailChangeLink(to: string, link: string) {
    if (!this.transporter) {
      if (IS_DEV_ENV) {
        this.logger.warn(`Gmail no está configurado. Enlace de cambio de correo para ${to}: ${link}`);
      } else {
        this.logger.error('Gmail no está configurado: no se ha enviado el enlace de cambio de correo');
      }
      return false;
    }

    return this.send(
      to,
      'Confirma tu nuevo correo en JOMIS',
      emailChangeText(link),
      emailChangeHtml(link),
      'el enlace de cambio de correo',
    );
  }

  // Aviso a la dirección antigua de que el correo ha cambiado, con la dirección nueva enmascarada.
  // Si no ha sido la persona, su único enlace ("No he sido yo") deshace el cambio: es la única
  // forma de recuperar la cuenta, porque desde ese momento la recuperación va al correo nuevo
  async sendEmailChangedNotice(to: string, newEmail: string, revertLink: string) {
    if (!this.transporter) {
      // El enlace deja la cuenta sin contraseña y sin sesiones: solo se escribe en desarrollo.
      // Allí cuenta como enviado: quien lo confirma anula el cambio si el aviso no ha salido, y
      // si no, en local no se podría probar el cambio de correo
      if (IS_DEV_ENV) {
        this.logger.warn(`Gmail no está configurado. Enlace para deshacer el cambio de correo: ${revertLink}`);
        return true;
      }
      this.logger.error('Gmail no está configurado: no se ha avisado del cambio de correo');
      return false;
    }

    return this.send(
      to,
      'Se ha cambiado el correo de tu cuenta de JOMIS',
      emailChangedText(maskEmail(newEmail), revertLink),
      emailChangedHtml(maskEmail(newEmail), revertLink),
      'el aviso de cambio de correo',
    );
  }

  // Alguien ha intentado crear una cuenta con un correo que ya tiene una. El registro responde
  // igual que con un correo nuevo (para no revelar qué correos están registrados), así que es este
  // aviso el que le dice al dueño qué ha pasado. Sin enlaces ni datos de quien lo intentó
  async sendRegistrationAttemptNotice(to: string) {
    if (!this.transporter) {
      this.logger.warn('Gmail no está configurado: no se ha avisado del intento de registro');
      return false;
    }

    return this.send(
      to,
      'Ya tienes una cuenta en JOMIS',
      registrationAttemptText(),
      registrationAttemptHtml(),
      'el aviso de intento de registro',
    );
  }

  // Alguien con otra cuenta ha intentado cambiar su correo a esta dirección, que ya tiene cuenta
  // (H51). La app le responde como si se hubiera mandado el enlace, así que es este aviso el que
  // le cuenta al dueño qué ha pasado. Sin enlaces ni datos de quien lo intentó
  async sendEmailChangeTakenNotice(to: string) {
    if (!this.transporter) {
      this.logger.warn('Gmail no está configurado: no se ha avisado del intento de cambio de correo');
      return false;
    }

    return this.send(
      to,
      'Alguien ha intentado usar tu correo en JOMIS',
      emailChangeTakenText(),
      emailChangeTakenHtml(),
      'el aviso de intento de cambio de correo',
    );
  }

  private async send(to: string, subject: string, text: string, html: string, what: string) {
    try {
      await this.transporter!.sendMail({ from: this.from, to, subject, text, html });
      return true;
    } catch (error) {
      // Sin el destinatario ni las credenciales en el log
      this.logger.error(`No se ha podido enviar ${what}: ${describeError(error)}`);
      return false;
    }
  }
}

// Mensajes de nodemailer traducidos a lo que hay que revisar
function describeError(error: unknown) {
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  if (code === 'EAUTH') {
    return 'Gmail ha rechazado el usuario o la contraseña de aplicación. Revisa GMAIL_USER y GMAIL_APP_PASSWORD, y que la cuenta tenga activada la verificación en dos pasos';
  }
  if (code === 'ETIMEDOUT' || code === 'ECONNECTION' || code === 'ESOCKET') {
    return `no hay conexión con smtp.gmail.com:465 (${code}). Puede que la red bloquee el puerto`;
  }
  return message ?? 'error desconocido';
}

// Colores del diseño de la app (frontend/src/constants/theme.ts). Van copiados porque el backend
// no puede importar el frontend; si cambian allí, hay que cambiarlos aquí
const COLOR = {
  background: '#1A1A1A',
  surface: '#363636',
  surfaceBehind: '#2B2B2B',
  border: '#888888',
  text: '#FFFFFF',
  textSecondary: '#C5C5C5',
  textError: '#FF8A80',
  lime: '#E7FE54',
  limeBorder: '#C1D636',
  onLime: '#000000',
};
const FONT = 'Aspekta,Arial,Helvetica,sans-serif';

// Plantilla común de los correos: fondo oscuro, la marca JOMIS en lima y una tarjeta. Con tablas y
// estilos en línea, que es lo único que respetan todos los clientes de correo (Gmail, Outlook…)
function layout(title: string, body: string) {
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><title>${title}</title></head>
<body style="margin:0;padding:0;background:${COLOR.background}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLOR.background}">
  <tr><td align="center" style="padding:32px 16px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;font-family:${FONT}">
      <tr><td style="padding:0 4px 20px;font-size:26px;font-weight:700;letter-spacing:4px;color:${COLOR.lime}">JOMIS</td></tr>
      <tr><td style="padding:28px 24px;background:${COLOR.surface};border:1px solid ${COLOR.border};border-radius:24px;color:${COLOR.text}">
        <h1 style="margin:0 0 16px;font-size:22px;line-height:28px;font-weight:600;color:${COLOR.text}">${title}</h1>
        ${body}
      </td></tr>
      <tr><td style="padding:20px 4px 0;font-size:12px;line-height:18px;color:${COLOR.textSecondary}">
        JOMIS · tu casa compartida, en orden<br>Este correo se ha enviado automáticamente; no respondas a él.
      </td></tr>
    </table>
  </td></tr>
</table>
</body></html>`;
}

function paragraph(text: string, style = '') {
  return `<p style="margin:0 0 12px;font-size:15px;line-height:22px;color:${COLOR.text};${style}">${text}</p>`;
}

function note(text: string) {
  return `<p style="margin:16px 0 0;font-size:13px;line-height:19px;color:${COLOR.textSecondary}">${text}</p>`;
}

// El único dato variable es el código, que son 8 dígitos generados por el servidor
function resetText(code: string, minutes: number) {
  return [
    `Tu código para restablecer la contraseña de JOMIS es: ${code}`,
    '',
    `Caduca en ${minutes} minutos y solo se puede usar una vez.`,
    'Si no has pedido cambiar la contraseña, ignora este email: tu cuenta sigue igual.',
  ].join('\n');
}

function resetHtml(code: string, minutes: number) {
  return layout(
    'Restablecer tu contraseña',
    `${paragraph('Introduce este código en la app de JOMIS:')}
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 20px">
          <tr><td style="padding:14px 24px;background:${COLOR.surfaceBehind};border:1px solid ${COLOR.limeBorder};border-radius:999px;font-family:${FONT};font-size:32px;font-weight:700;letter-spacing:8px;color:${COLOR.lime}">${code}</td></tr>
        </table>
        ${paragraph(`Caduca en ${minutes} minutos y solo se puede usar una vez.`)}
        ${note('Si no has pedido cambiar la contraseña, ignora este email: tu cuenta sigue igual.')}`,
  );
}

function verificationText(link: string) {
  return [
    'Confirma tu email en JOMIS',
    '',
    `Pulsa este enlace para confirmar tu email: ${link}`,
    '',
    'El enlace caduca en 24 horas.',
    'Si no has creado una cuenta en JOMIS, ignora este email.',
  ].join('\n');
}

function verificationHtml(link: string) {
  return layout(
    'Confirma tu email en JOMIS',
    `${paragraph('Pulsa el botón para confirmar tu email y empezar a organizar tu casa.')}
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 20px">
          <tr><td style="background:${COLOR.lime};border:1px solid ${COLOR.limeBorder};border-radius:999px">
            <a href="${link}" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:16px;font-weight:600;color:${COLOR.onLime};text-decoration:none;border-radius:999px">Confirmar mi email</a>
          </td></tr>
        </table>
        ${paragraph('El enlace caduca en 24 horas.')}
        ${note('Si no has creado una cuenta en JOMIS, ignora este email.')}`,
  );
}

// Aviso tras el cambio. Sin enlaces a propósito: así nadie puede imitarlo para robar datos
function changedText(reason: 'cambio' | 'recuperación') {
  const how = reason === 'cambio' ? 'desde «Mi cuenta»' : 'con un código de recuperación';
  return [
    `La contraseña de tu cuenta de JOMIS se ha cambiado ${how}.`,
    '',
    'Si has sido tú, no tienes que hacer nada.',
    'Si no has sido tú, entra en JOMIS, pulsa «¿Has olvidado tu contraseña?» y recupera tu cuenta cuanto antes.',
    'Por seguridad, se ha cerrado la sesión en todos los dispositivos.',
  ].join('\n');
}

function changedHtml(reason: 'cambio' | 'recuperación') {
  const how = reason === 'cambio' ? 'desde «Mi cuenta»' : 'con un código de recuperación';
  return layout(
    'Se ha cambiado tu contraseña',
    `${paragraph(`La contraseña de tu cuenta de JOMIS se ha cambiado ${how}.`)}
        ${paragraph('Si has sido tú, no tienes que hacer nada.')}
        ${paragraph('Si no has sido tú, entra en JOMIS, pulsa «¿Has olvidado tu contraseña?» y recupera tu cuenta cuanto antes.', `font-weight:700;color:${COLOR.textError}`)}
        ${note('Por seguridad, se ha cerrado la sesión en todos los dispositivos.')}`,
  );
}

function emailChangeText(link: string) {
  return [
    'Confirma tu nuevo correo en JOMIS',
    '',
    `Pulsa este enlace para usar este correo en tu cuenta de JOMIS: ${link}`,
    '',
    'El enlace caduca en 24 horas. Hasta que lo pulses, tu cuenta sigue con el correo de antes.',
    'Si no has pedido este cambio, ignora este email.',
  ].join('\n');
}

function emailChangeHtml(link: string) {
  return layout(
    'Confirma tu nuevo correo',
    `${paragraph('Pulsa el botón para usar este correo en tu cuenta de JOMIS.')}
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 20px">
          <tr><td style="background:${COLOR.lime};border:1px solid ${COLOR.limeBorder};border-radius:999px">
            <a href="${link}" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:16px;font-weight:600;color:${COLOR.onLime};text-decoration:none;border-radius:999px">Confirmar mi nuevo correo</a>
          </td></tr>
        </table>
        ${paragraph('El enlace caduca en 24 horas. Hasta que lo pulses, tu cuenta sigue con el correo de antes.')}
        ${note('Si no has pedido este cambio, ignora este email.')}`,
  );
}

// Todo texto que no escribe el servidor se escapa antes de meterlo en el HTML de un correo
function escapeHtml(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// "nuevo@ejemplo.com" -> "n••••@ejemplo.com": se reconoce sin dárselo entero a quien lea el
// correo antiguo. El dominio va tras la ÚLTIMA arroba: una parte local entre comillas puede
// llevar otra ("a@b"@dominio.com)
function maskEmail(email: string) {
  const at = email.lastIndexOf('@');
  const local = at >= 0 ? email.slice(0, at) : email;
  const domain = at >= 0 ? email.slice(at + 1) : '';
  return `${local.slice(0, 1)}${'•'.repeat(Math.max(local.length - 1, 1))}@${domain}`;
}

// Aviso tras el cambio, con un solo enlace: el de deshacerlo
const REVERT_EXPLANATION =
  'Devolveremos tu correo, cerraremos la sesión en todos los dispositivos y tendrás que elegir una contraseña nueva con «¿Has olvidado tu contraseña?». El enlace vale 7 días.';

function emailChangedText(masked: string, revertLink: string) {
  return [
    `El correo de tu cuenta de JOMIS ha cambiado a ${masked}.`,
    '',
    'Si has sido tú, no tienes que hacer nada. A partir de ahora entras con el correo nuevo.',
    `Si no has sido tú, alguien conoce tu contraseña. Deshaz el cambio con este enlace: ${revertLink}`,
    REVERT_EXPLANATION,
  ].join('\n');
}

function emailChangedHtml(masked: string, revertLink: string) {
  return layout(
    'Se ha cambiado tu correo',
    `${paragraph(`El correo de tu cuenta de JOMIS ha cambiado a <strong>${escapeHtml(masked)}</strong>.`)}
        ${paragraph('Si has sido tú, no tienes que hacer nada. A partir de ahora entras con el correo nuevo.')}
        ${paragraph('Si no has sido tú, alguien conoce tu contraseña. Deshaz el cambio cuanto antes:', `font-weight:700;color:${COLOR.textError}`)}
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 20px">
          <tr><td style="background:${COLOR.lime};border:1px solid ${COLOR.limeBorder};border-radius:999px">
            <a href="${revertLink}" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:16px;font-weight:600;color:${COLOR.onLime};text-decoration:none;border-radius:999px">No he sido yo: deshacer el cambio</a>
          </td></tr>
        </table>
        ${note(REVERT_EXPLANATION)}`,
  );
}

const REGISTRATION_ATTEMPT = [
  'Alguien ha intentado crear una cuenta en JOMIS con este correo, pero ya tienes una.',
  'Si has sido tú, entra con tu correo y tu contraseña, o con Google si la creaste así. Si no la recuerdas, pulsa «¿Has olvidado tu contraseña?».',
];
const REGISTRATION_ATTEMPT_NOTE = 'Si no has sido tú, no tienes que hacer nada: nadie ha entrado en tu cuenta.';

function registrationAttemptText() {
  return [...REGISTRATION_ATTEMPT, '', REGISTRATION_ATTEMPT_NOTE].join('\n');
}

function registrationAttemptHtml() {
  return layout(
    'Ya tienes una cuenta',
    `${REGISTRATION_ATTEMPT.map((text) => paragraph(text)).join('\n        ')}
        ${note(REGISTRATION_ATTEMPT_NOTE)}`,
  );
}

const EMAIL_CHANGE_TAKEN = [
  'Alguien ha intentado poner este correo en otra cuenta de JOMIS, pero ya tienes una cuenta con él, así que no se ha cambiado nada.',
  'Tu cuenta sigue igual: entra con tu correo y tu contraseña, o con Google si la creaste así.',
];
const EMAIL_CHANGE_TAKEN_NOTE = 'Si no has sido tú, no tienes que hacer nada: nadie ha entrado en tu cuenta.';

function emailChangeTakenText() {
  return [...EMAIL_CHANGE_TAKEN, '', EMAIL_CHANGE_TAKEN_NOTE].join('\n');
}

function emailChangeTakenHtml() {
  return layout(
    'Tu correo ya tiene cuenta',
    `${EMAIL_CHANGE_TAKEN.map((text) => paragraph(text)).join('\n        ')}
        ${note(EMAIL_CHANGE_TAKEN_NOTE)}`,
  );
}
