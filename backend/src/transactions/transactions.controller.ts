import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { limiteDePagina } from './expenses.controller';
import { CurrentUser } from '../common/current-user.decorator';
import { LimitePorIp } from '../common/limite-por-ip.guard';
import { TransactionsService } from './transactions.service';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { SettleDebtDto } from './dto/settle-debt.dto';
import { CreateReceiptTransactionDto } from './dto/create-receipt-transaction.dto';

const QUINCE_MINUTOS = 15 * 60 * 1000;

@Controller('transactions')
export class TransactionsController {
  constructor(private readonly transactionsService: TransactionsService) {}

  @Post()
  create(
    @Body() createTransactionDto: CreateTransactionDto,
    @CurrentUser() userId: string,
  ) {
    // El usuario de la sesión solo decide quién no recibe el aviso de cobro (UT1018)
    return this.transactionsService.create(createTransactionDto, userId);
  }

  @Post('from-receipt')
  createFromReceipt(
    @Body() dto: CreateReceiptTransactionDto,
    @CurrentUser() userId: string,
  ) {
    return this.transactionsService.createFromReceipt(dto, userId);
  }

  // Con `limit` (1-100) devuelve una página { items, next_cursor }; `before` pide la siguiente (M9)
  @Get()
  findUsersTransactions(
    @Query('apartment_id') apartmentId: string | undefined,
    @CurrentUser() userId: string,
    @Query('limit') limit?: string,
    @Query('before') before?: string,
  ) {
    return this.transactionsService.findUsersTransactions(
      apartmentId,
      userId,
      limit === undefined ? undefined : { limit: limiteDePagina(limit), before: before || undefined },
    );
  }

  // Ruta pública (sin sesión): límite por IP para que nadie la use para probar códigos ni para
  // cargar el cálculo de balances. La pantalla del balance compartido hace una petición por visita
  @Get('public-balance/:inviteCode')
  @UseGuards(LimitePorIp(30, QUINCE_MINUTOS))
  getPublicApartmentBalance(@Param('inviteCode') inviteCode: string) {
    return this.transactionsService.getPublicApartmentBalance(inviteCode);
  }

  @Get(':apartmentId/my-summary')
  getMyPersonalSummary(
    @Param('apartmentId') apartmentId: string,
    @CurrentUser() userId: string,
  ) {
    return this.transactionsService.getPersonalSummary(apartmentId, userId);
  }

  @Get(':apartmentId/settle-up')
  getSettleUp(
    @Param('apartmentId') apartmentId: string,
    @CurrentUser() userId: string,
  ) {
    return this.transactionsService.getSettleUp(apartmentId, userId);
  }

  // El deudor avisa de que ha pagado
  @Post(':apartmentId/settle')
  markAsPaid(
    @Param('apartmentId') apartmentId: string,
    @Body() settleDebtDto: SettleDebtDto,
    @CurrentUser() userId: string,
  ) {
    return this.transactionsService.markAsPaid(
      apartmentId,
      userId,
      settleDebtDto,
    );
  }

  // El acreedor confirma que ha recibido el pago
  @Post(':id/confirm')
  confirmPayment(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() userId: string,
  ) {
    return this.transactionsService.confirmPayment(id, userId);
  }

  // El acreedor indica que el pago no le ha llegado
  @Post(':id/reject')
  rejectPayment(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() userId: string,
  ) {
    return this.transactionsService.rejectPayment(id, userId);
  }
}
