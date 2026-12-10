import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { AssignmentStatus } from '@prisma/client';
import { fechaEnCasa } from '../common/app-time-zone';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from './notifications.service';

// El único proceso programado del backend (H47 y H32). Cada 15 minutos:
//   1. los turnos sin hacer cuyo día ya pasó pasan a «atrasados» (overdue), y a quien los tenía
//      le llega el aviso «Tarea atrasada» (también como push);
//   2. se crean los recordatorios «Tarea próxima a vencer» de los turnos que empiezan en las
//      próximas 3 horas, y salen como push (AVISOS_CREADOS).
// Si el backend se reinicia o se pierde una vuelta, la siguiente lo recupera: las dos cosas
// miran el estado actual y la restricción única de Notification evita repetir un recordatorio
@Injectable()
export class RecordatoriosCron {
  private readonly logger = new Logger(RecordatoriosCron.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  @Cron('*/15 * * * *', { name: 'recordatorios-y-atrasadas' })
  async cadaCuartoDeHora() {
    await this.marcarAtrasadas();
    await this.notifications.crearRecordatoriosParaTodos();
  }

  async marcarAtrasadas() {
    try {
      const hoy = new Date(`${fechaEnCasa()}T00:00:00.000Z`);
      const sinHacer = [AssignmentStatus.pending, AssignmentStatus.accepted];
      const atrasadas = await this.prisma.taskAssignment.findMany({
        where: { status: { in: sinHacer }, due_date: { lt: hoy } },
        select: {
          id: true,
          user_id: true,
          due_date: true,
          user: { select: { chore_reminders: true } },
          task: { select: { id: true, title: true, points: true, apartment_id: true } },
        },
      });
      if (atrasadas.length === 0) return;
      // Solo los que siguen sin hacer: si alguien lo entrega mientras tanto, no se toca
      const { count } = await this.prisma.taskAssignment.updateMany({
        where: { id: { in: atrasadas.map((a) => a.id) }, status: { in: sinHacer } },
        data: { status: AssignmentStatus.overdue },
      });
      if (count === 0) return;
      this.logger.log(`${count} turnos pasan a atrasados`);
      const marcadas = await this.prisma.taskAssignment.findMany({
        where: { id: { in: atrasadas.map((a) => a.id) }, status: AssignmentStatus.overdue },
        select: { id: true },
      });
      const ids = new Set(marcadas.map((a) => a.id));
      await this.notifications.avisarAtrasadas(atrasadas.filter((a) => ids.has(a.id)));
    } catch (error) {
      const motivo = error instanceof Error ? error.message : 'error desconocido';
      this.logger.warn(`No se han podido marcar los turnos atrasados: ${motivo}`);
    }
  }
}
