import { Body, Controller, Delete, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentUser } from '../common/current-user.decorator';
import { ParseUUIDPipe } from '../common/parse-uuid.pipe';
import { ApartmentMembershipService } from './apartment-membership.service';
import { GiveAdminRoleDto } from './dto/give-admin-role.dto';

// UT1017 · Administrar / salir de una casa. Va aparte de ApartmentsController para que
// ApartmentsService siga dependiendo solo de Prisma
@Controller('apartments')
export class ApartmentMembershipController {
  constructor(private readonly membership: ApartmentMembershipService) {}

  // El usuario abandona la casa (PA-1017.02 a PA-1017.04)
  @Post(':id/leave')
  @HttpCode(200)
  leave(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() userId: string) {
    return this.membership.leave(id, userId);
  }

  // El administrador da su rol a otro miembro (PA-1017.05)
  @Post(':id/admin')
  @HttpCode(200)
  giveAdminRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GiveAdminRoleDto,
    @CurrentUser() userId: string,
  ) {
    return this.membership.giveAdminRole(id, userId, dto.user_id);
  }

  // El administrador elimina a otro miembro de la casa (UT1701)
  @Delete(':id/members/:userId')
  @HttpCode(200)
  removeMember(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) memberId: string,
    @CurrentUser() userId: string,
  ) {
    return this.membership.removeMember(id, userId, memberId);
  }
}
