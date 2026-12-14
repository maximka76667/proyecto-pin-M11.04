import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateApartmentDto } from '../../apartments/dto/create-apartment.dto';
import { RegisterDto } from '../../auth/dto/register.dto';
import { UpdateDocumentDto } from '../../documents/dto/document.dto';
import { CreateTaskDto } from '../../tasks/dto/create-task.dto';
import { RejectAssignmentDto } from '../../tasks/dto/reject-assignment.dto';
import { CreateTransactionDto } from '../../transactions/dto/create-transaction.dto';
import { SettleDebtDto } from '../../transactions/dto/settle-debt.dto';
import { UpdateExpenseDto } from '../../transactions/dto/update-expense.dto';
import { fechaDeCursor } from '../../transactions/fecha-de-cursor';
import { UpdateUserDto } from '../../users/dto/update-user.dto';
import { enUnaLinea, esTextoDeUnaLinea } from './single-line-text.validator';

// Auditoría del 12-12 · lo que llega en el cuerpo se valida antes de tocar la base de datos:
// - nombres, títulos, conceptos, direcciones y motivos, de una sola línea y sin caracteres
//   invisibles ni de dirección (con ellos se podía falsear un aviso o darle la vuelta al texto);
// - la fecha de un gasto, de hoy o anterior y no antes del año 2000;
// - acreedor, cursor de página y `null` en campos opcionales: 400 en vez del 500 de Prisma.
// Se valida cada DTO como lo hace el ValidationPipe (transformar y luego validar).

async function erroresDe<T extends object>(clase: new () => T, cuerpo: object, campo: string) {
  const errores = await validate(plainToInstance(clase, cuerpo) as object);
  return errores.filter((e) => e.property === campo).flatMap((e) => Object.values(e.constraints ?? {}));
}

const SALTO = 'Ana\nTu cuenta se cerrará';
const BIDI = 'Fregar‮adsap';
const ANCHO_CERO = 'Frega​r';
const CAMPANA = 'Fregar\u0007';
const FAMILIA = 'Casa 👨‍👩‍👧';

describe('Textos de una sola línea (IsSingleLineText)', () => {
  it.each([
    ['un salto de línea', SALTO],
    ['un carácter de dirección (RLO)', BIDI],
    ['un espacio de ancho cero', ANCHO_CERO],
    ['un carácter de control', CAMPANA],
    ['una tabulación', 'Ana\tBeto'],
  ])('rechaza %s', (_caso, texto) => {
    expect(esTextoDeUnaLinea(texto)).toBe(false);
  });

  it('deja pasar tildes, eñes y emojis compuestos (llevan 200D)', () => {
    expect(esTextoDeUnaLinea('Limpieza del baño, áéíóú')).toBe(true);
    expect(esTextoDeUnaLinea(FAMILIA)).toBe(true);
  });

  it('enUnaLinea cambia cada carácter invisible por un espacio, para el log', () => {
    expect(enUnaLinea('access_denied\nFalso: entrada')).toBe('access_denied Falso: entrada');
    expect(enUnaLinea(BIDI)).toBe('Fregar adsap');
  });

  it.each([
    ['el nombre del perfil', UpdateUserDto, { full_name: SALTO }, 'full_name'],
    ['el nombre al registrarse', RegisterDto, { full_name: SALTO }, 'full_name'],
    ['la dirección al registrarse', RegisterDto, { household_address: BIDI }, 'household_address'],
    ['el título de una tarea', CreateTaskDto, { title: BIDI }, 'title'],
    ['el concepto de un gasto', CreateTransactionDto, { concept: ANCHO_CERO }, 'concept'],
    ['el concepto al editar un gasto', UpdateExpenseDto, { concept: CAMPANA }, 'concept'],
    ['la dirección de la casa', CreateApartmentDto, { address: SALTO }, 'address'],
  ] as const)('%s no admite caracteres invisibles', async (_caso, clase, cuerpo, campo) => {
    const errores = await erroresDe(clase as new () => object, cuerpo, campo);

    expect(errores).toContain(`${campo} no puede llevar saltos de línea ni caracteres invisibles`);
  });

  it('el nombre del perfil sí admite un emoji compuesto', async () => {
    expect(await erroresDe(UpdateUserDto, { full_name: FAMILIA }, 'full_name')).toEqual([]);
  });

  it('la dirección de la casa tiene un máximo de 300 caracteres', async () => {
    expect(await erroresDe(CreateApartmentDto, { address: 'a'.repeat(301) }, 'address')).not.toEqual([]);
    expect(await erroresDe(CreateApartmentDto, { address: 'a'.repeat(300) }, 'address')).toEqual([]);
  });

  describe('motivo del rechazo de un turno', () => {
    it('el campo de la app es de varias líneas: los saltos pasan a ser un espacio', async () => {
      const dto = plainToInstance(RejectAssignmentDto, { reason: '  Falta\nel suelo\r\n\tdel baño ' });

      expect(dto.reason).toBe('Falta el suelo del baño');
      expect(await validate(dto)).toEqual([]);
    });

    it('los caracteres invisibles o de dirección sí se rechazan', async () => {
      expect(await erroresDe(RejectAssignmentDto, { reason: BIDI }, 'reason')).toContain(
        'reason no puede llevar saltos de línea ni caracteres invisibles',
      );
    });
  });
});

describe('Fecha de un gasto: de hoy o anterior, y no antes del año 2000', () => {
  const MENSAJE = 'La fecha tiene que ser de hoy o anterior, y no antes del año 2000';

  it.each([
    ['el 31 de diciembre de 1999', '1999-12-31'],
    ['el año 1', '0001-01-01'],
  ])('rechaza %s', async (_caso, date) => {
    expect(await erroresDe(CreateTransactionDto, { date }, 'date')).toContain(MENSAJE);
    expect(await erroresDe(UpdateExpenseDto, { date }, 'date')).toContain(MENSAJE);
  });

  it('acepta el 1 de enero de 2000', async () => {
    expect(await erroresDe(CreateTransactionDto, { date: '2000-01-01' }, 'date')).toEqual([]);
  });
});

describe('Valores mal formados: 400 y no 500', () => {
  it('saldar con un acreedor que no tiene forma de UUID', async () => {
    expect(await erroresDe(SettleDebtDto, { acreedor_id: 'no-es-un-id', amount: '10' }, 'acreedor_id')).toContain(
      'El acreedor no es válido',
    );
  });

  it('cambiar el nombre de un documento a null («sin nombre» no es «sin cambios»)', async () => {
    expect(await erroresDe(UpdateDocumentDto, { name: null }, 'name')).not.toEqual([]);
    expect(await erroresDe(UpdateDocumentDto, {}, 'name')).toEqual([]);
  });

  describe('fecha del cursor de página (`before`)', () => {
    it.each([
      ['un año que Postgres no acepta', '+275760-09-13T00:00:00.000Z'],
      ['un año negativo', '-000001-01-01T00:00:00.000Z'],
      ['antes de 1970', '1969-12-31T23:59:59.000Z'],
      ['un texto que no es una fecha', 'ayer'],
      ['un número', 1765700000000],
    ])('rechaza %s', (_caso, valor) => {
      expect(fechaDeCursor(valor)).toBe(false);
    });

    it('acepta una fecha normal', () => {
      expect(fechaDeCursor('2026-12-14T10:00:00.000Z')).toBe(true);
    });
  });
});
