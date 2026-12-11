// Las listas de gastos y movimientos sin `apartment_id` enseñaban todo lo del usuario en cualquier
// casa, también la de la que ya se fue (y los cambios que se hicieran después en ella). Sin casa
// pedida, se usa la casa en la que vive ahora; sin ninguna, un id que no coincide con nada
const NINGUNA_CASA = '00000000-0000-0000-0000-000000000000';

type ConCasas = {
  userApartment: {
    findFirst(args: {
      where: { user_id: string };
      select: { apartment_id: true };
    }): Promise<{ apartment_id: string } | null>;
  };
};

export async function casaPedidaOActual(
  prisma: ConCasas,
  apartmentId: string | undefined,
  userId: string,
): Promise<string> {
  if (apartmentId) return apartmentId;
  const actual = await prisma.userApartment.findFirst({
    where: { user_id: userId },
    select: { apartment_id: true },
  });
  return actual?.apartment_id ?? NINGUNA_CASA;
}
