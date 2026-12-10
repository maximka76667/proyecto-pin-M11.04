import { BadRequestException, ParseUUIDPipe as NestParseUUIDPipe } from '@nestjs/common';
import { esUuid } from './uuid';

export const ID_NO_VALIDO = 'El identificador no tiene el formato correcto';

// Accepts RFC 4122 UUIDs as well as general PostgreSQL 32-hex UUIDs (e.g. seed data).
// Con el mensaje en español (H29): el de Nest es «Validation failed (uuid is expected)»
export class ParseUUIDPipe extends NestParseUUIDPipe {
  constructor() {
    super({ exceptionFactory: () => new BadRequestException(ID_NO_VALIDO) });
  }

  protected override isUUID(str: unknown): boolean {
    return esUuid(str);
  }
}
