import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../common/current-user.decorator';
import { UpdateExpenseDto } from './dto/update-expense.dto';
import { ExpensesService } from './expenses.service';

// `limit` de una página de la lista: un entero de 1 a 100
export function limiteDePagina(valor: string): number {
  const limite = Number(valor);
  if (!Number.isInteger(limite) || limite < 1 || limite > 100) {
    throw new BadRequestException('limit tiene que ser un número entero entre 1 y 100');
  }
  return limite;
}

@Controller()
export class ExpensesController {
  constructor(private readonly expensesService: ExpensesService) {}

  // Lo más reciente primero, con los productos de cada ticket agrupados bajo él. Con `limit`
  // (1-100) devuelve una página { items, next_cursor } y `before` pide la siguiente (M9); sin
  // él, todo el historial como antes
  @Get('expenses')
  list(
    @Query('apartment_id') apartmentId: string | undefined,
    @CurrentUser() userId: string,
    @Query('limit') limit?: string,
    @Query('before') before?: string,
  ) {
    if (limit === undefined) return this.expensesService.list(apartmentId, userId);
    return this.expensesService.list(apartmentId, userId, {
      limit: limiteDePagina(limit),
      before: before || undefined,
    });
  }

  // M9: un gasto o un ticket suelto (id de gasto o de ticket)
  @Get('expenses/:id')
  findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() userId: string) {
    return this.expensesService.findOne(id, userId);
  }

  @Patch('expenses/:id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateExpenseDto,
    @CurrentUser() userId: string,
  ) {
    return this.expensesService.update(id, dto, userId);
  }

  // La versión que el cliente cargó va en la query: DELETE no lleva cuerpo de forma fiable
  @Delete('expenses/:id')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('version', ParseIntPipe) version: number,
    @CurrentUser() userId: string,
  ) {
    return this.expensesService.remove(id, version, userId);
  }

  @Delete('receipts/:id')
  removeReceipt(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('version', ParseIntPipe) version: number,
    @CurrentUser() userId: string,
  ) {
    return this.expensesService.removeReceipt(id, version, userId);
  }
}
