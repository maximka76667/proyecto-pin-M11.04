import { BadRequestException } from '@nestjs/common';
import bcrypt from 'bcrypt';
import { crearPrismaEnMemoria } from '../../../test/prisma-en-memoria';
import { AuthService } from '../auth.service';
import { PasswordService } from './password.service';
import { PASSWORD_MESSAGES, RESET_CODE_MAX_ATTEMPTS, RESET_DONE } from './password-policy';

// «¿Has olvidado tu contraseña?» · código de 8 cifras por correo y contraseña nueva.
// Auditoría (Fase 1, S1 y S2) y 12-12: quien conocía la contraseña antigua pierde, al restablecerla,
// todo lo que pudo dejar preparado: sesiones, un cambio de correo pendiente (con él se quedaría la
// cuenta), los móviles que reciben los avisos, la cuenta de Google que hubiera vinculado y los
// enlaces de verificación pendientes. Con el Prisma en memoria y el AuthService de verdad.

const db = crearPrismaEnMemoria();

const ALEX = 'a1a1a1a1-1111-4111-8111-111111111111';
const BEA = 'b2b2b2b2-2222-4222-8222-222222222222';
const EMAIL = 'alex@ejemplo.com';

describe('Recuperar la contraseña con el código del correo', () => {
  let passwords: PasswordService;
  let auth: AuthService;
  let codigoRecibido: string | null;
  let avisos: string[];
  let hashInicial: string;

  beforeAll(async () => {
    hashInicial = await bcrypt.hash('Clave1234', 4);
  });

  beforeEach(async () => {
    const usuario = (id: string, email: string) => ({
      id,
      email,
      full_name: email.split('@')[0],
      is_landlord: false,
      password_hash: hashInicial,
      google_subject: id === ALEX ? 'google-del-intruso' : null,
      email_verified_at: new Date('2026-11-01T00:00:00.000Z'),
    });
    const lejos = new Date('2099-01-01T00:00:00.000Z');
    db.cargar({
      User: [usuario(ALEX, EMAIL), usuario(BEA, 'bea@ejemplo.com')],
      PasswordResetCode: [],
      AuthSession: [
        { id: 'c0c0c0c0-0000-4000-8000-000000000001', token_hash: 'sesion-de-alex', user_id: ALEX, expires_at: lejos },
        { id: 'c0c0c0c0-0000-4000-8000-000000000002', token_hash: 'sesion-de-bea', user_id: BEA, expires_at: lejos },
      ],
      EmailChangeToken: [
        {
          id: 'c0c0c0c0-0000-4000-8000-000000000003',
          user_id: ALEX,
          new_email: 'intruso@ejemplo.com',
          token_hash: 'cambio-pendiente',
          expires_at: lejos,
        },
      ],
      PushToken: [
        { id: 'c0c0c0c0-0000-4000-8000-000000000004', user_id: ALEX, token: 'ExponentPushToken[intruso]' },
        { id: 'c0c0c0c0-0000-4000-8000-000000000005', user_id: BEA, token: 'ExponentPushToken[bea]' },
      ],
      EmailVerificationToken: [
        { id: 'c0c0c0c0-0000-4000-8000-000000000006', user_id: ALEX, token_hash: 'verificacion', expires_at: lejos },
      ],
    });

    codigoRecibido = null;
    avisos = [];
    const mail = {
      sendPasswordResetCode: jest.fn(async (_email: string, codigo: string) => {
        codigoRecibido = codigo;
        return true;
      }),
      sendPasswordChangedNotice: jest.fn(async (email: string) => {
        avisos.push(email);
        return true;
      }),
    };
    const config = {
      get: () => undefined,
      getOrThrow: () => 'clave-jwt-de-pruebas',
    };
    auth = new AuthService(db.prisma as never, config as never, mail as never);
    passwords = new PasswordService(db.prisma as never, auth, mail as never, config as never);
  });

  const restablecer = (code: string, new_password = 'NuevaClave99') =>
    passwords.resetPassword({ email: EMAIL, code, new_password, confirm_password: new_password });

  async function pedirCodigo() {
    await passwords.issueResetCode(EMAIL);
    expect(codigoRecibido).toMatch(/^\d{8}$/);
    return codigoRecibido!;
  }

  const filasDeAlex = (modelo: string) => db.filasDe(modelo).filter((f) => f.user_id === ALEX);

  it('con el código correcto cambia la contraseña y avisa al correo de la cuenta', async () => {
    const codigo = await pedirCodigo();

    await expect(restablecer(codigo)).resolves.toEqual({ message: RESET_DONE });

    const alex = db.filasDe('User').find((u) => u.id === ALEX)!;
    expect(await bcrypt.compare('NuevaClave99', alex.password_hash as string)).toBe(true);
    expect(avisos).toEqual([EMAIL]);
  });

  it('el código se guarda como HMAC, nunca en claro', async () => {
    const codigo = await pedirCodigo();

    expect(JSON.stringify(db.filasDe('PasswordResetCode'))).not.toContain(codigo);
  });

  it('cierra todas sus sesiones, anula el cambio de correo pendiente y olvida sus móviles', async () => {
    await restablecer(await pedirCodigo());

    expect(filasDeAlex('AuthSession')).toEqual([]);
    expect(filasDeAlex('EmailChangeToken')).toEqual([]);
    expect(filasDeAlex('PushToken')).toEqual([]);
    expect(filasDeAlex('EmailVerificationToken')).toEqual([]);
    expect(filasDeAlex('PasswordResetCode')).toEqual([]);
  });

  it('desvincula la cuenta de Google que hubiera vinculado quien entró', async () => {
    await restablecer(await pedirCodigo());

    expect(db.filasDe('User').find((u) => u.id === ALEX)!.google_subject).toBeNull();
  });

  it('no toca nada de las demás cuentas', async () => {
    await restablecer(await pedirCodigo());

    expect(db.filasDe('AuthSession').map((s) => s.user_id)).toEqual([BEA]);
    expect(db.filasDe('PushToken').map((p) => p.user_id)).toEqual([BEA]);
  });

  it('el código solo vale una vez', async () => {
    const codigo = await pedirCodigo();
    await restablecer(codigo);

    await expect(restablecer(codigo, 'OtraClave77')).rejects.toThrow(
      new BadRequestException(PASSWORD_MESSAGES.invalidOrExpiredCode),
    );
  });

  it(`tras ${RESET_CODE_MAX_ATTEMPTS} códigos incorrectos ni el bueno sirve`, async () => {
    const codigo = await pedirCodigo();
    const malo = codigo === '00000000' ? '11111111' : '00000000';
    for (let i = 0; i < RESET_CODE_MAX_ATTEMPTS; i++) {
      await expect(restablecer(malo)).rejects.toThrow(BadRequestException);
    }

    await expect(restablecer(codigo)).rejects.toThrow(
      new BadRequestException(PASSWORD_MESSAGES.invalidOrExpiredCode),
    );
    expect(filasDeAlex('AuthSession')).toHaveLength(1);
  });

  it('con un código incorrecto no se cierra ninguna sesión ni se toca nada', async () => {
    const codigo = await pedirCodigo();
    const malo = codigo === '00000000' ? '11111111' : '00000000';

    await expect(restablecer(malo)).rejects.toThrow(BadRequestException);

    expect(filasDeAlex('AuthSession')).toHaveLength(1);
    expect(filasDeAlex('EmailChangeToken')).toHaveLength(1);
    expect(filasDeAlex('PushToken')).toHaveLength(1);
  });

  it('la nueva tiene que ser distinta de la actual', async () => {
    await expect(restablecer(await pedirCodigo(), 'Clave1234')).rejects.toThrow(
      new BadRequestException(PASSWORD_MESSAGES.sameAsCurrent),
    );
  });

  it('un correo que no existe no recibe código y responde igual', async () => {
    await passwords.issueResetCode('nadie@ejemplo.com');

    expect(codigoRecibido).toBeNull();
    expect(passwords.requestReset('nadie@ejemplo.com')).toEqual(passwords.requestReset(EMAIL));
  });
});
