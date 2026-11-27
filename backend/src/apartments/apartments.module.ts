import { Module } from '@nestjs/common';
import { TransactionsModule } from '../transactions/transactions.module';
import { ApartmentMembershipController } from './apartment-membership.controller';
import { ApartmentMembershipService } from './apartment-membership.service';
import { ApartmentsService } from './apartments.service';
import { ApartmentsController } from './apartments.controller';

@Module({
  // Salir de una casa (UT1017) mira las cuentas pendientes con TransactionsService
  imports: [TransactionsModule],
  controllers: [ApartmentsController, ApartmentMembershipController],
  providers: [ApartmentsService, ApartmentMembershipService],
})
export class ApartmentsModule {}
