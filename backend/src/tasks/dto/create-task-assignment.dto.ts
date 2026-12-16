import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsDateString,
  IsOptional,
  Matches,
  Validate,
  ValidateIf,
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { IsDueDateInRange } from './due-date-range.validator';
import { normalizeTaskTime, TASK_TIME_MESSAGE, TASK_TIME_PATTERN } from './task-time';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// user_id o user_ids, uno de los dos. Con los dos a la vez, cada @ValidateIf se saltaba las reglas
// del otro y un user_id que no era un UUID llegaba a Prisma: 500 (auditoría del 16-12)
@ValidatorConstraint({ name: 'soloUnoDeLosDos', async: false })
class SoloUnoDeLosDos implements ValidatorConstraintInterface {
  validate(_value: unknown, args: ValidationArguments) {
    const dto = args.object as CreateTaskAssignmentDto;
    return dto.user_id === undefined || dto.user_ids === undefined;
  }

  defaultMessage() {
    return 'Envía user_id o user_ids, no los dos';
  }
}

export class CreateTaskAssignmentDto {
  // Se valida si llega, o si falta también user_ids (entonces es obligatorio)
  @ValidateIf(
    (dto: CreateTaskAssignmentDto) => dto.user_id !== undefined || dto.user_ids === undefined,
  )
  @Matches(UUID_REGEX, {
    message: 'user_id must be a UUID',
  })
  user_id?: string;

  @ValidateIf((dto: CreateTaskAssignmentDto) => dto.user_ids !== undefined)
  @Validate(SoloUnoDeLosDos)
  @IsArray()
  @ArrayNotEmpty()
  // Como los demás DTO: una casa no tiene más de 100 personas
  @ArrayMaxSize(100)
  @Matches(UUID_REGEX, {
    each: true,
    message: 'user_ids must contain valid UUIDs',
  })
  user_ids?: string[];

  @IsDateString()
  @IsDueDateInRange()
  due_date: string;

  // Acepta "9:30" y lo guarda como "09:30"
  @Transform(normalizeTaskTime)
  @Matches(TASK_TIME_PATTERN, { message: TASK_TIME_MESSAGE })
  due_time: string;

  // Asignar aunque la persona tenga esa franja ocupada en su calendario (como en el reparto).
  // Las tareas que ya tiene asignadas siguen sin poder solaparse
  @IsOptional()
  @IsBoolean()
  ignore_calendar?: boolean;
}
