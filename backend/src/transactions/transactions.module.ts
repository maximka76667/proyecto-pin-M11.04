import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { TransactionsService } from './transactions.service';
import { TransactionsController } from './transactions.controller';
import { ExpensesController } from './expenses.controller';
import { ExpensesService } from './expenses.service';

@Module({
  // Los avisos de UT1018 no se piden aquí: los servicios emiten eventos (expense.events.ts)
  imports: [UsersModule],
  controllers: [TransactionsController, ExpensesController],
  providers: [TransactionsService, ExpensesService],
  // Para saber si alguien tiene cuentas pendientes antes de salir de una casa (UT1017)
  exports: [TransactionsService],
})
export class TransactionsModule {}
