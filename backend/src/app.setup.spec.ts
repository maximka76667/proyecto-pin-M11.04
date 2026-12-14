import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { configureApp } from './app.setup';

// Auditoría del 12-12 · las respuestas de la API llevan sesiones, correos, deudas y nombres:
// ningún navegador ni proxy intermedio debe guardarlas (en un ordenador compartido se verían con
// «Atrás» o en la caché). configureApp pone Cache-Control: no-store en todas.
describe('configureApp · ninguna respuesta se guarda en caché', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [AppController],
      providers: [AppService],
    }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('una respuesta correcta lleva Cache-Control: no-store', async () => {
    const respuesta = await request(app.getHttpServer()).get('/');

    expect(respuesta.status).toBe(200);
    expect(respuesta.headers['cache-control']).toBe('no-store');
  });

  it('un error (ruta que no existe) también', async () => {
    const respuesta = await request(app.getHttpServer()).get('/no-existe');

    expect(respuesta.status).toBe(404);
    expect(respuesta.headers['cache-control']).toBe('no-store');
  });
});
