import { ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

// PA-1017.01 (y RNF-01): lo que recibe quien pide o cambia datos de una casa que no es la suya
export const NO_PERTENECES = 'No perteneces a este piso';

// Lanza 403 si el usuario no es miembro del piso. Busca el par (usuario, piso), así que un piso
// que no existe y uno ajeno dan la misma respuesta y no se revela qué pisos existen. Es la misma
// comprobación que ya hacen por su cuenta tareas, gastos, documentos, avisos y puntos
export async function asegurarMiembro(
  prisma: Pick<Prisma.TransactionClient, 'userApartment'>,
  apartmentId: string,
  userId: string,
): Promise<void> {
  // ?apartment_id=a&apartment_id=b llega como array: Prisma lo rechazaba y la respuesta era 500
  if (typeof apartmentId === 'object' && apartmentId !== null) {
    throw new ForbiddenException(NO_PERTENECES);
  }
  let miembro: { user_id: string } | null;
  try {
    miembro = await prisma.userApartment.findUnique({
      where: { user_id_apartment_id: { user_id: userId, apartment_id: apartmentId } },
      select: { user_id: true },
    });
  } catch (error) {
    // Un id que ni siquiera es un UUID no puede ser una casa suya: 403 en vez de un 500
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2023') {
      throw new ForbiddenException(NO_PERTENECES);
    }
    throw error;
  }

  if (!miembro) {
    throw new ForbiddenException(NO_PERTENECES);
  }
}
