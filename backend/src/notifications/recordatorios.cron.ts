import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { AssignmentStatus } from '@prisma/client';
import { fechaEnCasa } from '../common/app-time-zone';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from './notifications.service';

// El único proceso programado del backend (H47 y H32). Cada 15 minutos:
//   1. los turnos sin hacer cuyo día ya pasó pasan a «atrasados» (overdue);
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
      const { count } = await this.prisma.taskAssignment.updateMany({
        where: {
          status: { in: [AssignmentStatus.pending, AssignmentStatus.accepted] },
          due_date: { lt: hoy },
        },
        data: { status: AssignmentStatus.overdue },
      });
      if (count > 0) this.logger.log(`${count} turnos pasan a atrasados`);
    } catch (error) {
      const motivo = error instanceof Error ? error.message : 'error desconocido';
      this.logger.warn(`No se han podido marcar los turnos atrasados: ${motivo}`);
    }
  }
}
