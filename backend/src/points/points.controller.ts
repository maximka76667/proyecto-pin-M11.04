import { BadRequestException, Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { CurrentUser } from '../common/current-user.decorator';
import { CompleteAssignmentDto } from './dto/complete-assignment.dto';
import { PointsService } from './points.service';
import { esUuid } from '../common/uuid';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Controller('points')
export class PointsController {
  constructor(private readonly pointsService: PointsService) {}

  // La persona asignada marca su tarea como hecha y gana los puntos
  @Patch('assignments/:id/complete')
  completeAssignment(
    @Param('id') assignmentId: string,
    @CurrentUser() userId: string,
    @Body() _body: CompleteAssignmentDto,
  ) {
    if (!UUID_PATTERN.test(assignmentId)) {
      throw new BadRequestException('El identificador no es válido');
    }
    return this.pointsService.completeAssignment(assignmentId, userId);
  }

  // Mis puntos del mes, los totales y mi posición en la casa
  @Get('me')
  me(
    @Query('apartment_id') apartmentId: string,
    @Query('month') month: string | undefined,
    @CurrentUser() userId: string,
  ) {
    // esUuid y no UUID_PATTERN.test: ?apartment_id[]=… (un array) pasaba la regex y daba 500
    if (!esUuid(apartmentId)) {
      throw new BadRequestException('apartment_id debe ser un UUID válido');
    }
    return this.pointsService.getMyPoints(apartmentId, userId, month);
  }

  // Ranking de la casa en un mes (AAAA-MM, por defecto el actual)
  @Get('ranking')
  ranking(
    @Query('apartment_id') apartmentId: string,
    @Query('month') month: string | undefined,
    @CurrentUser() userId: string,
  ) {
    // esUuid y no UUID_PATTERN.test: ?apartment_id[]=… (un array) pasaba la regex y daba 500
    if (!esUuid(apartmentId)) {
      throw new BadRequestException('apartment_id debe ser un UUID válido');
    }
    return this.pointsService.getRanking(apartmentId, userId, month);
  }
}
