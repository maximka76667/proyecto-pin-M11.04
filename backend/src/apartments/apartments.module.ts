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
  // Eliminar la cuenta (M11) saca antes de la casa con las mismas reglas que abandonarla
  exports: [ApartmentMembershipService],
})
export class ApartmentsModule {}
