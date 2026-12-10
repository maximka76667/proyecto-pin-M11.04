import { Transform } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const ALLOWED_NOTE_COLORS = [
  'lavender',
  'blue',
  'terracotta',
  'gold',
] as const;

export const ALLOWED_NOTE_ICONS = [
  'heart-outline',
  'egg-fried',
  'bed-outline',
  'heart-broken-outline',
  'cart-outline',
  'pizza',
  'trash-can-outline',
  'broom',
  'lightbulb-outline',
  'none',
] as const;

export class CreateNoteDto {
  @Matches(UUID_PATTERN)
  apartment_id: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1, { message: 'La nota no puede estar vacía' })
  @MaxLength(280, { message: 'La nota no puede superar los 280 caracteres' })
  content: string;

  @IsOptional()
  @IsIn(ALLOWED_NOTE_COLORS, { message: 'El color de la nota no es válido' })
  color?: (typeof ALLOWED_NOTE_COLORS)[number];

  @IsOptional()
  @IsIn(ALLOWED_NOTE_ICONS, { message: 'El icono de la nota no es válido' })
  icon?: (typeof ALLOWED_NOTE_ICONS)[number];
}
