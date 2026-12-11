import { Transform } from 'class-transformer';
import { IsOptional, IsString, Matches, MaxLength, MinLength, ValidateIf } from 'class-validator';

// Permisiva: los ids de seed no son UUID estrictos
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const recortar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
// Un campo de formulario vacío (o null, en JSON) cuenta como «no enviado». Con null llegaba al
// servicio y daba un 500 al recortarlo
const vacioANada = ({ value }: { value: unknown }) =>
  value === null ? undefined : typeof value === 'string' ? value.trim() || undefined : value;

// Los campos llegan en un formulario multipart (junto al archivo), por eso todo son textos
export class CreateDocumentDto {
  @Matches(UUID_PATTERN, { message: 'apartment_id must be a UUID-like identifier' })
  apartment_id: string;

  @Transform(recortar)
  @IsString()
  @MinLength(1, { message: 'El nombre no puede estar vacío' })
  @MaxLength(80, { message: 'El nombre no puede superar los 80 caracteres' })
  name: string;

  @IsOptional()
  @Transform(vacioANada)
  @IsString()
  @MaxLength(2048)
  url?: string;
}

export class UpdateDocumentDto {
  // null no es «sin cambios»: un documento no se queda sin nombre (antes, 500 en Prisma)
  @ValidateIf((_dto: unknown, value: unknown) => value !== undefined)
  @Transform(recortar)
  @IsString()
  @MinLength(1, { message: 'El nombre no puede estar vacío' })
  @MaxLength(80, { message: 'El nombre no puede superar los 80 caracteres' })
  name?: string;

  @IsOptional()
  @Transform(vacioANada)
  @IsString()
  @MaxLength(2048)
  url?: string;
}
