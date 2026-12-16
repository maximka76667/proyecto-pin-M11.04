import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, MaxLength } from 'class-validator';
import { IsOptionalNotNull } from '../../common/validators/optional-not-null.validator';
import { IsRequiredText } from '../../common/validators/required-text.validator';
import { IsSingleLineText } from '../../common/validators/single-line-text.validator';

export const NOMBRE_VACIO = 'El nombre no puede estar vacío';
export const NOMBRE_LARGO = 'El nombre no puede superar los 50 caracteres';
export const SUPPORTED_LANGUAGES = ['es', 'en', 'eu', 'va', 'pl', 'ru'] as const;
export type PreferredLanguage = (typeof SUPPORTED_LANGUAGES)[number];

// Se valida el nombre ya recortado (PA-1016.02 y .03): los espacios de los extremos no
// cuentan para los 50 caracteres, un nombre de solo espacios cuenta como vacío y null
// también (sin esto, null llegaba al servicio y daba 500)
const recortarNombre = ({ value }: { value: unknown }) => {
  if (typeof value === 'string') return value.trim();
  if (value === null) return '';
  return value;
};

// El correo no se cambia por aquí: va por POST /auth/change-email, que pide la contraseña y
// confirma la dirección nueva con un enlace. Mandar `email` a esta ruta da 400
export class UpdateUserDto {
  @IsOptional()
  @Transform(recortarNombre)
  @IsRequiredText({ message: NOMBRE_VACIO })
  @MaxLength(50, { message: NOMBRE_LARGO })
  @IsSingleLineText()
  full_name?: string;

  // Interruptor «Recordatorios de tareas» del perfil (H47): se guarda aquí y no en el móvil,
  // porque es el servidor quien manda los recordatorios. null da 400 (antes, 500 en Prisma)
  @IsOptionalNotNull()
  @IsBoolean({ message: 'chore_reminders tiene que ser true o false' })
  chore_reminders?: boolean;
  @IsOptionalNotNull()
  @IsIn(SUPPORTED_LANGUAGES, { message: 'Idioma no soportado' })
  preferred_language?: PreferredLanguage;
}
