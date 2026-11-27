import { ParseUUIDPipe as NestParseUUIDPipe } from '@nestjs/common';

// Accepts RFC 4122 UUIDs as well as general PostgreSQL 32-hex UUIDs (e.g. seed data)
export class ParseUUIDPipe extends NestParseUUIDPipe {
  protected override isUUID(str: unknown): boolean {
    return (
      typeof str === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str)
    );
  }
}
