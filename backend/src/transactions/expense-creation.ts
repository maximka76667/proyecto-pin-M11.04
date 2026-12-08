import { BadRequestException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { asegurarMiembro } from '../common/membership';
import { PrismaService } from '../prisma/prisma.service';
import { GASTO_CREADO, GastoCreado } from './expense.events';
import { buildExpenseRows } from './expense-rows';

export async function createManualExpense(
  prisma: PrismaService,
  events: EventEmitter2 | undefined,
  dto: CreateTransactionDto,
  currentUserId: string,
) {
  const hasMultipleDebtors = Boolean(dto.to_user_ids?.length);
  const debtorIds = hasMultipleDebtors
    ? Array.from(new Set(dto.to_user_ids))
    : dto.to_user_id
      ? [dto.to_user_id]
      : [];

  await asegurarMiembro(prisma, dto.apartment_id, currentUserId);

  if (debtorIds.length === 0) {
    throw new BadRequestException('At least one debtor must be specified');
  }

  const payerId = dto.from_user_id;
  const expectedMembers = new Set([payerId, ...debtorIds]);
  const members = await prisma.userApartment.findMany({
    where: {
      apartment_id: dto.apartment_id,
      user_id: { in: [...expectedMembers] },
    },
    select: { user_id: true },
  });

  if (members.length !== expectedMembers.size) {
    throw new BadRequestException(
      'All participants must belong to the apartment',
    );
  }

  if (debtorIds.every((id) => id === payerId)) {
    return [];
  }

  const { expense, transactions } = buildExpenseRows({
    apartmentId: dto.apartment_id,
    payerId,
    totalCents: Math.round(Number(dto.amount) * 100),
    concept: dto.concept,
    category: dto.category,
    date: dto.date ? new Date(dto.date) : undefined,
    participantIds: debtorIds,
  });

  await prisma.$transaction(async (tx) => {
    await tx.expense.create({ data: expense });
    await tx.transaction.createMany({ data: transactions });
  });

  await events?.emitAsync(
    GASTO_CREADO,
    new GastoCreado(transactions, currentUserId),
  );
  return hasMultipleDebtors ? transactions : transactions[0];
}
