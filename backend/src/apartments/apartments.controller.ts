import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
} from '@nestjs/common';
import { ApartmentsService } from './apartments.service';
import { CreateApartmentDto } from './dto/create-apartment.dto';
import { UpdateApartmentDto } from './dto/update-apartment.dto';
import { JoinApartmentDto } from './dto/join-apartment.dto';
import { CurrentUser } from '../common/current-user.decorator';
import { ParseUUIDPipe } from '../common/parse-uuid.pipe';

@Controller('apartments')
export class ApartmentsController {
  constructor(private readonly apartmentsService: ApartmentsService) {}

  @Post()
  create(@Body() createApartmentDto: CreateApartmentDto, @CurrentUser() userId: string) {
    return this.apartmentsService.create(createApartmentDto, userId);
  }

  @Post('join')
  join(@Body() joinApartmentDto: JoinApartmentDto, @CurrentUser() userId: string) {
    return this.apartmentsService.join(joinApartmentDto, userId);
  }

  @Post(':id/invitation')
  generateInvitation(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() userId: string,
  ) {
    return this.apartmentsService.generateInvitation(id, userId);
  }

  @Get(':id/members')
  findMembers(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() userId: string,
  ) {
    return this.apartmentsService.findMembers(id, userId);
  }

  // La casa de quien llama, no todas (UT1017)
  @Get()
  findMine(@CurrentUser() userId: string) {
    return this.apartmentsService.findMine(userId);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateApartmentDto: UpdateApartmentDto,
    @CurrentUser() userId: string,
  ) {
    return this.apartmentsService.update(id, updateApartmentDto, userId);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() userId: string) {
    return this.apartmentsService.remove(id, userId);
  }
}
