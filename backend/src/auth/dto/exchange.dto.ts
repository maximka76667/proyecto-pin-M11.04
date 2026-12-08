import { IsString, Matches, MaxLength } from 'class-validator';

// POST /auth/exchange: el código que llega en la URL (verificación de email o login con Google)
// y el verifier que la app recibió al empezar ese flujo
export class ExchangeDto {
  @IsString()
  @MaxLength(2048)
  code!: string;

  @IsString()
  @Matches(/^[0-9a-f]{64}$/)
  verifier!: string;
}
