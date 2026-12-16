
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  IsUUID,
  IsIn,
  MaxLength,

} from 'class-validator';

import { TransactionCategory } from '@prisma/client';
import { CATEGORIAS_DE_GASTO } from '../categorias';
import { IsRealDate } from '../../common/validators/real-date.validator';
import { FECHA_NO_VALIDA, IsNotFutureDate } from './not-future-date.validator';
import { IsSingleLineText } from '../../common/validators/single-line-text.validator';

// Accepts RFC 4122 UUIDs and general PostgreSQL 32-hex UUIDs (e.g. seed data)
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export class CreateTransactionDto {
  @Matches(UUID_REGEX, {
    message: '$property must be a UUID',
  })
  apartment_id: string;

  @Matches(UUID_REGEX, {
    message: '$property must be a UUID',
  })
  from_user_id: string;

  // Single debtor (backward compatibility)
  @IsOptional()
  @Matches(UUID_REGEX, {
    message: '$property must be a UUID',
  })
  to_user_id?: string;

  // Multiple debtors (the expense will be split equally among them)
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  // Tope como en los demás DTO (participant_ids, user_ids): una casa no tiene más de 100 personas
  @ArrayMaxSize(100)
  @Matches(UUID_REGEX, {
    each: true,
    message: 'to_user_ids must contain valid UUIDs',
  })
  to_user_ids?: string[];

  // Positive, up to 2 decimals and capped at 10,000.00.
  // The lookahead rejects zero ("0", "0.0", "00.00")
  @Matches(/^(?!0+(\.0{1,2})?$)(?:(?:\d{1,4}(\.\d{1,2})?)|10000(\.0{1,2})?)$/, {
    message:
      'amount must be a positive number no greater than 10000.00 with up to 2 decimals (e.g. "12.50")',
  })
  amount: string;
  // What the expense was for (e.g. "Compra del súper"). Optional in the API so older
  // clients keep working, but the "new expense" form always sends it.
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @IsSingleLineText()
  concept?: string;

  @IsEnum(TransactionCategory)
  // payment y pending quedan fuera: solo los gestiona el flujo de saldar deudas
  @IsIn(CATEGORIAS_DE_GASTO)
  category: TransactionCategory;

  // Día en que ocurrió el gasto (YYYY-MM-DD). Si no se envía, la base de datos pone hoy.
  @IsOptional()
  // Un día que existe: @IsDateString daba por buena 2026-11-31 y se guardaba como 1 de diciembre (H40)
  @IsRealDate({ message: FECHA_NO_VALIDA })
  @IsNotFutureDate()
  date?: string;
}
