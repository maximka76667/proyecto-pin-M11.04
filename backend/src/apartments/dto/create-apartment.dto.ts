import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  NOMBRE_DE_CASA,
  NOMBRE_DE_CASA_MENSAJE,
  normalizarNombreDeCasa,
} from './apartment-name';
import { IsSingleLineText } from '../../common/validators/single-line-text.validator';

export class CreateApartmentDto {
  @Transform(normalizarNombreDeCasa)
  @IsString()
  @IsNotEmpty({ message: 'Nombre obligatorio' })
  @Matches(NOMBRE_DE_CASA, { message: NOMBRE_DE_CASA_MENSAJE })
  name: string;

  @IsString()
  @IsNotEmpty()
  @IsSingleLineText()
  @MaxLength(300)
  address: string;

  @IsOptional()
  @IsUUID()
  landlord_id?: string | null;
}
