import { ForbiddenException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { NotesService } from './notes.service';

const USER = '22222222-2222-2222-2222-222222222222';
const OTHER_USER = '33333333-3333-4333-8333-333333333333';
const APARTMENT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const NOTE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

describe('NotesService', () => {
  const prisma = {
    userApartment: { findUnique: jest.fn() },
    apartmentNote: {
      findMany: jest.fn(),
      create: jest.fn(),
      findUnique: jest.fn(),
      delete: jest.fn(),
    },
  };
  let service: NotesService;

  beforeEach(async () => {
    jest.resetAllMocks();
    prisma.userApartment.findUnique.mockResolvedValue({ user_id: USER });
    const moduleRef = await Test.createTestingModule({
      providers: [NotesService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = moduleRef.get(NotesService);
  });

  it('lists only notes belonging to the requested apartment for a member', async () => {
    prisma.apartmentNote.findMany.mockResolvedValue([]);

    await service.list(APARTMENT, USER);

    expect(prisma.apartmentNote.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { apartment_id: APARTMENT }, take: 50 }),
    );
  });

  it('does not let a non-member create a shared note', async () => {
    prisma.userApartment.findUnique.mockResolvedValue(null);

    await expect(
      service.create(
        { apartment_id: APARTMENT, content: 'Nota compartida' },
        USER,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.apartmentNote.create).not.toHaveBeenCalled();
  });

  it('persists chosen color and icon when creating a shared note', async () => {
    const saved = {
      id: NOTE,
      apartment_id: APARTMENT,
      created_by: USER,
      content: 'Comprar huevos',
      color: 'blue',
      icon: 'egg-fried',
      created_at: new Date(),
      creator: { full_name: 'Leo' },
    };
    prisma.apartmentNote.create.mockResolvedValue(saved);

    const result = await service.create(
      {
        apartment_id: APARTMENT,
        content: 'Comprar huevos',
        color: 'blue',
        icon: 'egg-fried',
      },
      USER,
    );

    expect(prisma.apartmentNote.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          apartment_id: APARTMENT,
          created_by: USER,
          content: 'Comprar huevos',
          color: 'blue',
          icon: 'egg-fried',
        },
      }),
    );
    expect(result).toEqual(saved);
  });

  it('only lets the author delete their shared note', async () => {
    prisma.apartmentNote.findUnique.mockResolvedValue({
      id: NOTE,
      apartment_id: APARTMENT,
      created_by: OTHER_USER,
    });

    await expect(service.remove(NOTE, USER)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.apartmentNote.delete).not.toHaveBeenCalled();
  });
});
