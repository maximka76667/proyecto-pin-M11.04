import { IsNotEmpty, IsNumberString, IsString, Matches } from 'class-validator';
import { UUID_REGEX } from '../../common/uuid';

export class SettleDebtDto {
  // Quien llama es el deudor, así que se indica a quién le ha pagado.
  // Sin @IsUUID: los ids de prueba (22222222-...) no son UUID RFC válidos; el servicio
  // solo acepta un acreedor con el que exista una deuda pendiente. Sí con la forma de un UUID:
  // con cualquier otro texto, Prisma fallaba al buscar en la columna uuid y daba un 500
  @IsString()
  @IsNotEmpty()
  @Matches(UUID_REGEX, { message: 'El acreedor no es válido' })
  acreedor_id: string;

  // Importe que vio el deudor; si ya no coincide con la deuda actual se rechaza
  @IsNumberString()
  amount: string;
}
