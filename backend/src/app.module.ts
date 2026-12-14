import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ApartmentsModule } from './apartments/apartments.module';
import { PrismaModule } from './prisma/prisma.module';
import { ScannerModule } from './scanner/scanner.module';
import { TransactionsModule } from './transactions/transactions.module';
import { UsersModule } from './users/users.module';
import { AccountModule } from './users/account/account.module';
import { TasksModule } from './tasks/tasks.module';
import { PointsModule } from './points/points.module';
import { AvailabilityModule } from './availability/availability.module';
import { AuthModule } from './auth/auth.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PushModule } from './push/push.module';
import { DocumentsModule } from './documents/documents.module';
import { NotesModule } from './notes/notes.module';
import { AuthMiddleware } from './auth/auth.middleware';
import { MiddlewareConsumer, RequestMethod } from '@nestjs/common';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    // Eventos de dominio (patrón Observer): las tareas y los gastos los emiten y
    // NotificationsListener crea los avisos; NotificationsService los anuncia y
    // PushListener los manda al móvil
    EventEmitterModule.forRoot(),
    // El proceso de recordatorios y turnos atrasados (notifications/recordatorios.cron.ts)
    ScheduleModule.forRoot(),
    PrismaModule,
    UsersModule,
    AccountModule,
    TransactionsModule,
    ApartmentsModule,
    TasksModule,
    PointsModule,
    ScannerModule,
    AvailabilityModule,
    AuthModule,
    NotificationsModule,
    PushModule,
    DocumentsModule,
    NotesModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(AuthMiddleware).forRoutes({ path: '*', method: RequestMethod.ALL });
  }
}
