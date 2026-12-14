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

// Movimientos: el número de página, desde 1
function numeroDePagina(valor: string): number {
  const pagina = Number(valor);
  if (!Number.isInteger(pagina) || pagina < 1) {
    throw new BadRequestException('page tiene que ser un número entero desde 1');
  }
  return pagina;
}

// Movimientos: un día «AAAA-MM-DD» que existe (2026-02-30 no pasa)
function diaDelFiltro(valor: string | undefined, nombre: string): string | undefined {
  if (!valor) return undefined;
  const dia = new Date(`${valor}T00:00:00.000Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(valor) ||
    Number.isNaN(dia.getTime()) ||
    dia.toISOString().slice(0, 10) !== valor
  ) {
    throw new BadRequestException(`${nombre} tiene que ser un día con el formato AAAA-MM-DD`);
  }
  return valor;
}

// Sin `version` (o con texto), ParseIntPipe respondía en inglés «Validation failed (numeric
// string is expected)»: el exceptionFactory en español solo cubre el ValidationPipe
const VERSION_DEL_GASTO = new ParseIntPipe({
  exceptionFactory: () => new BadRequestException('Falta la versión del gasto'),
});

@Controller()
export class ExpensesController {
  constructor(private readonly expensesService: ExpensesService) {}

  // Lo más reciente primero, con los productos de cada ticket agrupados bajo él. Con `limit`
  // (1-100) devuelve una página { items, next_cursor } y `before` pide la siguiente (M9); sin
  // él, todo el historial como antes. Con `page` (Movimientos) son páginas numeradas
  // { items, page, total_pages, total }, y `from`/`to` (AAAA-MM-DD, incluidos) filtran por día
  @Get('expenses')
  list(
    @Query('apartment_id') apartmentId: string | undefined,
    @CurrentUser() userId: string,
    @Query('limit') limit?: string,
    @Query('before') before?: string,
    @Query('page') page?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    if (page !== undefined) {
      const desde = diaDelFiltro(from, 'from');
      const hasta = diaDelFiltro(to, 'to');
      if (desde && hasta && desde > hasta) {
        throw new BadRequestException('La fecha de inicio no puede ser posterior a la de fin');
      }
      return this.expensesService.listPorPaginas(apartmentId, userId, {
        pagina: numeroDePagina(page),
        limit: limit === undefined ? 20 : limiteDePagina(limit),
        desde,
        hasta,
      });
    }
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
    @Query('version', VERSION_DEL_GASTO) version: number,
    @CurrentUser() userId: string,
  ) {
    return this.expensesService.remove(id, version, userId);
  }

  @Delete('receipts/:id')
  removeReceipt(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('version', VERSION_DEL_GASTO) version: number,
    @CurrentUser() userId: string,
  ) {
    return this.expensesService.removeReceipt(id, version, userId);
  }
}
