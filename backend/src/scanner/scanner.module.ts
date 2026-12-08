import { Module } from '@nestjs/common';
import { PasswordThrottlerGuard } from '../auth/password/password-throttler.guard';
import { ScannerController } from './scanner.controller';
import { ScannerService } from './scanner.service';

@Module({
  controllers: [ScannerController],
  // El límite de lecturas por persona (ThrottlerModule es global, se configura en AuthModule)
  providers: [ScannerService, PasswordThrottlerGuard],
})
export class ScannerModule {}
