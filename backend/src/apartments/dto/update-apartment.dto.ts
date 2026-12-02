import { OmitType, PartialType } from '@nestjs/mapped-types';
import { CreateApartmentDto } from './create-apartment.dto';

// El administrador de la casa (landlord_id) solo cambia con POST /apartments/:id/admin (UT1017),
// que comprueba quién da el rol y a quién: aquí no se acepta
export class UpdateApartmentDto extends PartialType(
  OmitType(CreateApartmentDto, ['landlord_id'] as const),
) {}
