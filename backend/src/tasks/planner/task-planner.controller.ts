import { BadRequestException, Body, Controller, Get, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../../common/current-user.decorator';
import { esUuid } from '../../common/uuid';
import { esDiaDeTurnoValido } from '../dto/due-date-range.validator';
import { ApplyPlanDto, SEMANA_NO_VALIDA, ValidatePlanDto } from './dto/plan-apartment.dto';
import { TaskPlannerService } from './task-planner.service';

@Controller('tasks/plan')
export class TaskPlannerController {
  constructor(private readonly plannerService: TaskPlannerService) {}

  // Propuesta de reparto de una semana (la siguiente, o la de ?week_start). No guarda nada
  @Get('preview')
  preview(
    @Query('apartment_id') apartmentId: string,
    @CurrentUser() userId: string,
    // ?ignore_calendar=true: reparte sin mirar la disponibilidad ni Google Calendar
    @Query('ignore_calendar') ignoreCalendar?: string,
    // ?week_start=AAAA-MM-DD: cualquier día de la semana que se quiere repartir
    @Query('week_start') weekStart?: string,
  ) {
    if (!esUuid(apartmentId)) {
      throw new BadRequestException('apartment_id debe ser un UUID válido');
    }
    // Un día que no existe (2026-99-99) daba un 500 al calcular la semana
    if (weekStart !== undefined && !esDiaDeTurnoValido(weekStart)) {
      throw new BadRequestException(SEMANA_NO_VALIDA);
    }
    return this.plannerService.preview(
      apartmentId,
      userId,
      undefined,
      ignoreCalendar === 'true',
      weekStart,
    );
  }

  // Comprueba una propuesta editada: qué asignaciones tienen solapes u otros problemas
  @Post('validate')
  validate(@Body() dto: ValidatePlanDto, @CurrentUser() userId: string) {
    return this.plannerService.validate(
      dto.apartment_id,
      userId,
      dto.assignments,
      undefined,
      dto.ignore_calendar === true,
      dto.week_start,
    );
  }

  // Crea las asignaciones (las editadas, o el reparto automático si no se envían).
  // El servidor las vuelve a validar antes de guardar nada
  @Post('apply')
  apply(@Body() dto: ApplyPlanDto, @CurrentUser() userId: string) {
    return this.plannerService.apply(
      dto.apartment_id,
      userId,
      dto.assignments,
      undefined,
      dto.ignore_calendar === true,
      dto.week_start,
    );
  }
}
