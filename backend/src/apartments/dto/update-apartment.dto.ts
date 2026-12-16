import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';
import {
  NOMBRE_DE_CASA,
  NOMBRE_DE_CASA_MENSAJE,
  normalizarNombreDeCasa,
} from './apartment-name';
import { IsSingleLineText } from '../../common/validators/single-line-text.validator';
import { IsOptionalNotNull } from '../../common/validators/optional-not-null.validator';

// Las mismas reglas que CreateApartmentDto, pero cada campo es opcional. No hereda con
// PartialType: su @IsOptional dejaba pasar null y Prisma respondía 500 (una casa no se queda sin
// nombre ni sin dirección).
// El administrador de la casa (landlord_id) solo cambia con POST /apartments/:id/admin (UT1017),
// que comprueba quién da el rol y a quién: aquí no se acepta
export class UpdateApartmentDto {
  @IsOptionalNotNull()
  @Transform(normalizarNombreDeCasa)
  @IsString()
  @IsNotEmpty({ message: 'Nombre obligatorio' })
  @Matches(NOMBRE_DE_CASA, { message: NOMBRE_DE_CASA_MENSAJE })
  name?: string;

  @IsOptionalNotNull()
  @IsString()
  @IsNotEmpty()
  @IsSingleLineText()
  @MaxLength(300)
  address?: string;
}
