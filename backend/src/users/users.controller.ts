import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Post,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthenticatedGuard } from '../common/authenticated.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { UsersService } from './users.service';
import { ImagenDemasiadoGrandeFilter, PESO_MAXIMO_AVATAR } from './avatar-image';
import { UpdateUserDto } from './dto/update-user.dto';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  getProfile(@CurrentUser() userId: string) {
    return this.usersService.getProfile(userId);
  }

  @Patch('me')
  updateProfile(
    @CurrentUser() userId: string,
    @Body() updateUserDto: UpdateUserDto,
  ) {
    return this.usersService.updateProfile(userId, updateUserDto);
  }

  @Post('me/avatar')
  // Con el límite, multer corta la subida en 5 MB en vez de cargar el archivo entero en
  // memoria; el filtro convierte su 413 en el 400 que pide la PA-1016.06
  // El guard da el 401 antes de que FileInterceptor lea la imagen en memoria. La app solo manda
  // "image": los topes de campos cortan los formularios con campos de sobra, como en el escáner
  @UseGuards(AuthenticatedGuard)
  @UseFilters(ImagenDemasiadoGrandeFilter)
  @UseInterceptors(
    FileInterceptor('image', {
      limits: { fileSize: PESO_MAXIMO_AVATAR, files: 1, fields: 2, fieldSize: 1024, parts: 3 },
    }),
  )
  uploadAvatar(
    @CurrentUser() userId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    return this.usersService.updateAvatar(userId, file);
  }

  @Delete('me/avatar')
  removeAvatar(@CurrentUser() userId: string) {
    return this.usersService.removeAvatar(userId);
  }

  // El usuario ha terminado u omitido el tutorial de bienvenida (UT1148). Se guarda en el
  // backend y no en el móvil para que no vuelva a salir en otro dispositivo
  @Post('me/tutorial')
  completeTutorial(@CurrentUser() userId: string) {
    return this.usersService.completeTutorial(userId);
  }
}
