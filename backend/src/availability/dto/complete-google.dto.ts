import { IsString, Matches, MaxLength } from 'class-validator';

// POST /availability/google/complete: el código cifrado que vuelve de Google y el nonce que la app
// recibió al pedir la conexión
export class CompleteGoogleDto {
  @IsString()
  @MaxLength(4096)
  calendar_code!: string;

  @IsString()
  @Matches(/^[0-9a-f]{64}$/)
  nonce!: string;
}
