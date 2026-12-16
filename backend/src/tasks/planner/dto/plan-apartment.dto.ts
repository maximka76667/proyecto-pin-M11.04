import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsOptional,
  Matches,
  ValidateNested,
} from 'class-validator';
import {
  normalizeTaskTime,
  TASK_TIME_MESSAGE,
  TASK_TIME_PATTERN,
} from '../../dto/task-time';
import { UUID_REGEX } from '../../../common/uuid';
import { IsRealDate } from '../../../common/validators/real-date.validator';
import { IsDueDateInRange } from '../../dto/due-date-range.validator';

// La semana que se reparte, como el día de un turno: un día real a menos de un año de hoy. Antes
// valía hasta 9999-12-31, que daba 500 al calcular el final de la semana
export const SEMANA_NO_VALIDA =
  'La semana debe ser un día real con el formato AAAA-MM-DD, a menos de un año de hoy';

// Una asignación de la propuesta, ya editada por la persona
export class PlanItemDto {
  // Como el resto de DTOs: @IsUUID() rechazaba los ids de la semilla
  @Matches(UUID_REGEX, { message: 'task_id debe ser un UUID válido' })
  task_id: string;

  @Matches(UUID_REGEX, { message: 'user_id debe ser un UUID válido' })
  user_id: string;

  @IsRealDate({ message: 'La fecha debe ser un día real con el formato AAAA-MM-DD' })
  date: string;

  @Transform(normalizeTaskTime)
  @Matches(TASK_TIME_PATTERN, { message: TASK_TIME_MESSAGE })
  time: string;
}

// POST /tasks/plan/validate: las asignaciones tal como están en pantalla
export class ValidatePlanDto {
  @Matches(UUID_REGEX, { message: 'apartment_id debe ser un UUID válido' })
  apartment_id: string;

  @IsArray()
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => PlanItemDto)
  assignments: PlanItemDto[];

  // Ignora la disponibilidad y Google Calendar, pero no las tareas ya asignadas
  @IsOptional()
  @IsBoolean()
  ignore_calendar?: boolean;
  // Cualquier día de la semana que se reparte (AAAA-MM-DD); sin él, la semana siguiente
  @IsOptional()
  @IsDueDateInRange({ message: SEMANA_NO_VALIDA })
  week_start?: string;
}

// POST /tasks/plan/apply: sin `assignments` se aplica el reparto automático tal cual
export class ApplyPlanDto {
  @Matches(UUID_REGEX, { message: 'apartment_id debe ser un UUID válido' })
  apartment_id: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => PlanItemDto)
  assignments?: PlanItemDto[];

  // Ignora la disponibilidad y Google Calendar, pero no las tareas ya asignadas
  @IsOptional()
  @IsBoolean()
  ignore_calendar?: boolean;
  // Cualquier día de la semana que se reparte (AAAA-MM-DD); sin él, la semana siguiente
  @IsOptional()
  @IsDueDateInRange({ message: SEMANA_NO_VALIDA })
  week_start?: string;
}
