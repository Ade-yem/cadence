import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { configureApp } from './../src/app.config.js';
import { AppModule } from './../src/app.module.js';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  it('TEST-W2C-CHK-001 renders the Cadence welcome page at GET /api/v1', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1')
      .expect('Content-Type', /html/)
      .expect(200);
    expect(response.text).toMatch(/cadence/i);
    expect(response.text).toContain('<svg');
  });

  it('/docs/openapi.json (GET)', async () => {
    const response = await request(app.getHttpServer())
      .get('/docs/openapi.json')
      .expect(200);

    expect(response.body.info.title).toBe('Cadence API');
    expect(response.body.paths['/api/v1']).toBeDefined();
  });

  afterEach(async () => {
    await app.close();
  });
});
