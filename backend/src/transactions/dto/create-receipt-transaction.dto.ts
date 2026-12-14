import {
  ArrayMinSize,
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsIn,
  IsOptional,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { TransactionCategory } from '@prisma/client';
import { CATEGORIAS_DE_GASTO } from '../categorias';
import { IsRealDate } from '../../common/validators/real-date.validator';
import { FECHA_NO_VALIDA, IsNotFutureDate } from './not-future-date.validator';

// Límites elegidos para que ninguna combinación pueda desbordar: el peor total posible es
// 99.999,99 € x 999 x 100 productos = 9.989.999.001 €, que cabe en la columna
// Decimal(12, 2) (máx. 9.999.999.999,99) y en céntimos sigue siendo un entero seguro de JS.
// Así basta con el ValidationPipe y no hace falta ninguna consulta a Prisma para rechazarlo.
export const MAX_PRECIO_UNIDAD = '99999.99';
export const MAX_CANTIDAD = 999;
export const MAX_PRODUCTOS = 100;

export class ReceiptItemDto {
  // Positivo, hasta 2 decimales y como mucho 5 cifras enteras (MAX_PRECIO_UNIDAD).
  // El lookahead rechaza el cero ("0", "0.0", "00.00")
  @Matches(/^(?!0+(\.0{1,2})?$)\d{1,5}(\.\d{1,2})?$/, {
    message: `unit_price must be a positive number with up to 2 decimals and at most ${MAX_PRECIO_UNIDAD}`,
  })
  unit_price: string;

  @IsInt()
  @Min(1)
  @Max(MAX_CANTIDAD)
  quantity: number;

  // Acaba como concepto de cada gasto: mismo tope que el concepto de un gasto manual. El
  // escáner ya corta los nombres a 100, esto frena a quien llame a la API directamente
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @Matches(/.*\S.*/)
  @MaxLength(100)
  name: string;

  // Quién comparte este producto (puede incluir al que paga). Si viene vacío, el producto
  // queda a cuenta del que paga: suma en el total del ticket pero no genera deuda.
  // Si no viene, se aplica participant_ids (formato anterior)
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @Matches(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    { each: true, message: 'each value in assigned_to must be a UUID-like identifier' },
  )
  assigned_to?: string[];
}

export class CreateReceiptTransactionDto {
  @Matches(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    { message: 'apartment_id must be a UUID-like identifier' },
  )
  apartment_id: string;

  // Formato anterior: reparte entre estas personas y el que paga los productos que no traen
  // assigned_to. Opcional: la app nueva asigna cada producto con assigned_to
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @Matches(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    { each: true, message: 'each value in participant_ids must be a UUID-like identifier' },
  )
  participant_ids?: string[];

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_PRODUCTOS)
  @ValidateNested({ each: true })
  @Type(() => ReceiptItemDto)
  items: ReceiptItemDto[];

  @IsIn(CATEGORIAS_DE_GASTO)
  category: TransactionCategory;

  @IsOptional()
  // Un día que existe: @IsDateString daba por buena 2026-11-31 y se guardaba como 1 de diciembre (H40)
  @IsRealDate({ message: FECHA_NO_VALIDA })
  @IsNotFutureDate()
  date?: string;
}
