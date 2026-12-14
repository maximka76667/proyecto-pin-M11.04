import { ConflictException, Logger } from '@nestjs/common';
import { DocumentsStorageService } from '../documents/documents-storage.service';
import { PrismaService } from '../prisma/prisma.service';

export const CASA_CON_MIEMBROS =
  'Solo puedes borrar la casa cuando eres la única persona que vive en ella';

// Borra una casa entera. Lo que el esquema no borra en cascada (gastos, tickets, tareas y sus
// turnos) va antes, en este orden; al borrar los turnos caen sus avisos e intercambios, y al
// borrar la casa, los miembros, puntos, notas y documentos. Los archivos de los documentos están
// en Storage y no caen con la fila: se apuntan antes y se borran después, solo si la casa se ha
// borrado de verdad.
// La usan la última persona que sale (ApartmentMembershipService) y el administrador que borra
// su casa (ApartmentsService.remove). Antes, borrar la casa solo funcionaba si estaba vacía:
// con una tarea o un gasto, Postgres rechazaba el borrado (RESTRICT) y la respuesta era 500.
// Con `soloSiQuedaSolo`, la casa solo se borra si esa persona es la única que vive en ella; la
// condición va en el propio borrado, así que nadie puede unirse entre la comprobación y el
// borrado, y si no se cumple la transacción deshace todo lo anterior
export async function eliminarCasaEntera(
  prisma: PrismaService,
  documentsStorage: DocumentsStorageService,
  logger: Logger,
  apartmentId: string,
  soloSiQuedaSolo?: string,
) {
  const documentos = prisma.apartmentDocument
    ? await prisma.apartmentDocument.findMany({
        where: { apartment_id: apartmentId, storage_path: { not: null } },
        select: { storage_path: true },
      })
    : [];

  await prisma.$transaction(async (tx) => {
    if (soloSiQuedaSolo) {
      const otros = await tx.userApartment.count({
        where: { apartment_id: apartmentId, user_id: { not: soloSiQuedaSolo } },
      });
      if (otros > 0) throw new ConflictException(CASA_CON_MIEMBROS);
    }
    await tx.transaction.deleteMany({ where: { apartment_id: apartmentId } });
    await tx.expense.deleteMany({ where: { apartment_id: apartmentId } });
    await tx.receipt.deleteMany({ where: { apartment_id: apartmentId } });
    await tx.taskAssignment.deleteMany({ where: { task: { apartment_id: apartmentId } } });
    await tx.task.deleteMany({ where: { apartment_id: apartmentId } });
    if (soloSiQuedaSolo) {
      const { count } = await tx.apartment.deleteMany({
        where: { id: apartmentId, user_apartments: { every: { user_id: soloSiQuedaSolo } } },
      });
      if (count === 0) throw new ConflictException(CASA_CON_MIEMBROS);
    } else {
      await tx.apartment.delete({ where: { id: apartmentId } });
    }
  });

  // Un archivo que no se puede borrar solo se registra: la casa ya no existe y nadie puede
  // abrirlo (el bucket es privado y el enlace firmado lo da el servidor)
  const rutas = documentos.flatMap((d) => (d.storage_path ? [d.storage_path] : []));
  const resultados = await Promise.allSettled(rutas.map((ruta) => documentsStorage.remove(ruta)));
  const fallidos = resultados.filter((r) => r.status === 'rejected').length;
  if (fallidos > 0) {
    logger.warn(
      `Casa borrada: ${fallidos} de ${rutas.length} archivos no se han podido borrar de Storage`,
    );
  }
}
