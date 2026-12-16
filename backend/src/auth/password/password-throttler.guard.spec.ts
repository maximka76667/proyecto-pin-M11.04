import { PasswordThrottlerGuard } from './password-throttler.guard';

// Auditoría del 12-12 · con qué clave cuenta los intentos el limitador "account" (registro,
// recuperación, reset, cambio de contraseña y de correo, escáner). Antes, con sesión siempre se
// contaba por usuario: bastaba mandar el token de una cuenta propia para saltarse el límite del
// correo de otra persona (registrarla, pedir su código o probar códigos de reset).
// Auditoría del 16-12 (C2): con el correo solo, un desconocido que supiera tu correo agotaba el
// límite y te dejaba sin recuperar la contraseña ni registrarte. Ahora cuenta el correo con la IP.

// getTracker es protegido y no usa nada del guard: se llama sobre su prototipo
const tracker = (peticion: Record<string, unknown>) =>
  (
    PasswordThrottlerGuard.prototype as unknown as {
      getTracker(req: Record<string, unknown>): Promise<string>;
    }
  ).getTracker(peticion);

describe('PasswordThrottlerGuard · clave del límite de intentos', () => {
  it('con un correo en el cuerpo cuenta por ese correo y la IP, aunque haya sesión', async () => {
    await expect(
      tracker({ userId: 'mi-cuenta', body: { email: 'victima@ejemplo.com' }, ip: '1.2.3.4' }),
    ).resolves.toBe('email:victima@ejemplo.com|ip:1.2.3.4');
  });

  it('el correo cuenta igual con mayúsculas o espacios', async () => {
    await expect(tracker({ body: { email: '  Victima@Ejemplo.COM ' }, ip: '1.2.3.4' })).resolves.toBe(
      'email:victima@ejemplo.com|ip:1.2.3.4',
    );
  });

  it('los intentos de otra IP con el mismo correo no gastan los del dueño (C2)', async () => {
    const intruso = await tracker({ body: { email: 'victima@ejemplo.com' }, ip: '6.6.6.6' });
    const dueno = await tracker({ body: { email: 'victima@ejemplo.com' }, ip: '1.2.3.4' });

    expect(intruso).not.toBe(dueno);
  });

  it('desde la misma IP, cada correo tiene su propio contador', async () => {
    const uno = await tracker({ body: { email: 'uno@ejemplo.com' }, ip: '1.2.3.4' });
    const otro = await tracker({ body: { email: 'otro@ejemplo.com' }, ip: '1.2.3.4' });

    expect(uno).not.toBe(otro);
  });

  it('sin correo y con sesión (cambiar la contraseña o el correo, escáner) cuenta por usuario', async () => {
    await expect(tracker({ userId: 'mi-cuenta', body: {}, ip: '1.2.3.4' })).resolves.toBe('user:mi-cuenta');
  });

  it('un correo vacío o que no es texto no cuenta como correo', async () => {
    await expect(tracker({ userId: 'mi-cuenta', body: { email: '   ' } })).resolves.toBe('user:mi-cuenta');
    await expect(tracker({ userId: 'mi-cuenta', body: { email: ['a@b.c'] } })).resolves.toBe('user:mi-cuenta');
  });

  it('sin correo ni sesión cuenta por IP', async () => {
    await expect(tracker({ body: undefined, ip: '1.2.3.4' })).resolves.toBe('ip:1.2.3.4');
  });
});
