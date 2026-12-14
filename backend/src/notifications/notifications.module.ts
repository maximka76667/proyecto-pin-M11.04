import { Module } from '@nestjs/common';
import { NotificationsController } from './notifications.controller';
import { NotificationsListener } from './notifications.listener';
import { NotificationsService } from './notifications.service';
import { RecordatoriosCron } from './recordatorios.cron';

// Ningún otro módulo importa este: las tareas y los gastos solo emiten eventos y
// NotificationsListener los escucha (patrón Observer)
@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, NotificationsListener, RecordatoriosCron],
})
export class NotificationsModule {}
