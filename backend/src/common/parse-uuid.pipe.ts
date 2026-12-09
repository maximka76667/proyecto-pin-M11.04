import { ParseUUIDPipe as NestParseUUIDPipe } from '@nestjs/common';
import { esUuid } from './uuid';

// Accepts RFC 4122 UUIDs as well as general PostgreSQL 32-hex UUIDs (e.g. seed data)
export class ParseUUIDPipe extends NestParseUUIDPipe {
  protected override isUUID(str: unknown): boolean {
    return esUuid(str);
  }
}
