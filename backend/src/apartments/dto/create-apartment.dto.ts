import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
} from 'class-validator';
import {
  NOMBRE_DE_CASA,
  NOMBRE_DE_CASA_MENSAJE,
  normalizarNombreDeCasa,
} from './apartment-name';

export class CreateApartmentDto {
  @Transform(normalizarNombreDeCasa)
  @IsString()
  @IsNotEmpty({ message: 'Nombre obligatorio' })
  @Matches(NOMBRE_DE_CASA, { message: NOMBRE_DE_CASA_MENSAJE })
  name: string;

  @IsString()
  @IsNotEmpty()
  address: string;

  @IsOptional()
  @IsUUID()
  landlord_id?: string | null;
}
