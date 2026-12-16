import { Transform } from 'class-transformer';
import { Matches } from 'class-validator';
import { IsRealDate } from '../../common/validators/real-date.validator';
import { normalizeTaskTime, TASK_TIME_MESSAGE, TASK_TIME_PATTERN } from './task-time';

// GET /tasks/:id/availability: quién del hogar está libre en esa franja
export class TaskAvailabilityQueryDto {
  // Un día que existe: con solo la regex, 2026-02-30 pasaba y Date lo convertía en el 2 de marzo
  @IsRealDate({ message: 'La fecha debe ser un día real con el formato AAAA-MM-DD' })
  due_date: string;

  @Transform(normalizeTaskTime)
  @Matches(TASK_TIME_PATTERN, { message: TASK_TIME_MESSAGE })
  due_time: string;
}
