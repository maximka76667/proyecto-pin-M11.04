import { Module } from '@nestjs/common';
import { TransactionsModule } from '../../transactions/transactions.module';
import { UsersModule } from '../users.module';
import { AccountController } from './account.controller';
import { AccountService } from './account.service';

@Module({
  imports: [UsersModule, TransactionsModule],
  controllers: [AccountController],
  providers: [AccountService],
})
export class AccountModule {}
