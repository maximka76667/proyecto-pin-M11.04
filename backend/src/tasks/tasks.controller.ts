import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CreateTaskDto } from './dto/create-task.dto';
import { TasksService } from './tasks.service';
import { TaskSwapsService } from './task-swaps.service';
import { CurrentUser } from '../common/current-user.decorator';
import { esUuid } from '../common/uuid';
import { UpdateTaskDto } from './dto/update-task.dto';
import { CreateTaskAssignmentDto } from './dto/create-task-assignment.dto';
import { CreateSwapRequestDto } from './dto/create-swap-request.dto';
import { TaskAvailabilityQueryDto } from './dto/task-availability-query.dto';
import { SetTaskPreferencesDto } from './dto/set-task-preferences.dto';

// Sin apartment_id, o con uno que no es un UUID, Prisma fallaba y respondía 500
function exigirApartmentId(apartmentId: unknown): string {
  if (!esUuid(apartmentId)) {
    throw new BadRequestException('apartment_id debe ser un UUID válido');
  }
  return apartmentId;
}

@Controller('tasks')
export class TasksController {
  constructor(
    private readonly tasksService: TasksService,
    private readonly taskSwapsService: TaskSwapsService,
  ) {}

  // --- Intercambios (swap). Declaradas antes que las rutas ':id' para que no las capturen. ---

  @Get('swap-requests/candidates')
  swapCandidates(
    @Query('apartment_id') apartmentId: string,
    @CurrentUser() userId: string,
    // El turno propio que se ofrece: si llega, cada candidato dice si chocaría (H8)
    @Query('from_assignment_id') fromAssignmentId?: string,
  ) {
    return this.taskSwapsService.listSwappableTasks(
      exigirApartmentId(apartmentId),
      userId,
      fromAssignmentId && esUuid(fromAssignmentId)
        ? fromAssignmentId
        : undefined,
    );
  }

  @Get('swap-requests')
  listSwaps(
    @Query('apartment_id') apartmentId: string,
    @CurrentUser() userId: string,
  ) {
    return this.taskSwapsService.listMySwaps(
      exigirApartmentId(apartmentId),
      userId,
    );
  }

  @Post('swap-requests')
  createSwap(@Body() dto: CreateSwapRequestDto, @CurrentUser() userId: string) {
    return this.taskSwapsService.createSwapRequest(
      dto.from_assignment_id,
      dto.to_assignment_id,
      userId,
      dto.ignore_calendar === true,
    );
  }

  @Post('swap-requests/:id/accept')
  acceptSwap(@Param('id') id: string, @CurrentUser() userId: string) {
    return this.taskSwapsService.acceptSwapRequest(id, userId);
  }

  @Post('swap-requests/:id/reject')
  rejectSwap(@Param('id') id: string, @CurrentUser() userId: string) {
    return this.taskSwapsService.rejectSwapRequest(id, userId);
  }

  @Delete('swap-requests/:id')
  cancelSwap(@Param('id') id: string, @CurrentUser() userId: string) {
    return this.taskSwapsService.cancelSwapRequest(id, userId);
  }

  @Post()
  create(@Body() createTaskDto: CreateTaskDto, @CurrentUser() userId: string) {
    return this.tasksService.create(createTaskDto, userId);
  }

  // Rutas de preferencias de tareas (UT1020). Deben ir antes de las rutas con :id
  @Get('preferences')
  getPreferences(
    @CurrentUser() userId: string,
    @Query('apartment_id') apartmentId?: string,
  ) {
    // Es opcional: sin él se usa la casa del usuario
    return this.tasksService.getUserPreferences(
      apartmentId ? exigirApartmentId(apartmentId) : undefined,
      userId,
    );
  }

  @Put('preferences')
  setPreferences(
    @Body() dto: SetTaskPreferencesDto,
    @CurrentUser() userId: string,
  ) {
    return this.tasksService.setUserPreferences(dto, userId);
  }

  @Post('preferences')
  createPreferences(
    @Body() dto: SetTaskPreferencesDto,
    @CurrentUser() userId: string,
  ) {
    return this.tasksService.setUserPreferences(dto, userId);
  }

  @Delete('preferences/:taskId')
  removePreference(
    @Param('taskId') taskId: string,
    @CurrentUser() userId: string,
  ) {
    return this.tasksService.removeUserPreference(taskId, userId);
  }

  @Post(':id/assignments')
  createAssignment(
    @Param('id') taskId: string,
    @Body() assignmentDto: CreateTaskAssignmentDto,
    @CurrentUser() currentUserId: string,
  ) {
    return this.tasksService.createAssignment(
      taskId,
      assignmentDto,
      currentUserId,
    );
  }

  // Herramienta de la demo: elimina todos los turnos del piso, incluso los ya completados.
  @Delete('assignments')
  removeApartmentAssignments(
    @Query('apartment_id') apartmentId: string,
    @CurrentUser() userId: string,
  ) {
    return this.tasksService.removeApartmentAssignments(
      exigirApartmentId(apartmentId),
      userId,
    );
  }

  // Quién del hogar está libre para la tarea en ese día y hora (diálogo "Asignar tarea")
  @Get(':id/availability')
  membersAvailability(
    @Param('id') taskId: string,
    @Query() query: TaskAvailabilityQueryDto,
    @CurrentUser() currentUserId: string,
  ) {
    if (!esUuid(taskId)) {
      throw new BadRequestException('El identificador no es válido');
    }
    return this.tasksService.membersAvailability(taskId, query, currentUserId);
  }

  @Delete('assignments/:id')
  removeAssignment(
    @Param('id') assignmentId: string,
    @CurrentUser() userId: string,
  ) {
    return this.tasksService.removeAssignment(assignmentId, userId);
  }

  @Get()
  findAll(
    @Query('apartment_id') apartmentId: string | undefined,
    @CurrentUser() userId: string,
  ) {
    // Siempre de una casa (UT1017): sin apartment_id devolvía las tareas de todas
    return this.tasksService.findAll(exigirApartmentId(apartmentId), userId);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @CurrentUser() userId: string) {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        id,
      )
    ) {
      throw new BadRequestException('El identificador no es válido');
    }

    return this.tasksService.findOne(id, userId);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updateTaskDto: UpdateTaskDto,
    @CurrentUser() userId: string,
  ) {
    return this.tasksService.update(id, updateTaskDto, userId);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @CurrentUser() userId: string) {
    return this.tasksService.remove(id, userId);
  }
}
