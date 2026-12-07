import { setDefaultAutoSelectFamily } from 'node:net';
import { NestFactory } from '@nestjs/core';

// Disable Happy Eyeballs auto-select-family so Node fetch/Resend does not stall on dual-stack/IPv6 routes.
setDefaultAutoSelectFamily(false);
import { ConfigService } from '@nestjs/config';
import { configureApp } from './app.config.js';
import { AppModule } from './app.module.js';
import type { EnvironmentVariables } from './config/environment.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  app.enableShutdownHooks();

  const configService = app.get(ConfigService<EnvironmentVariables, true>);
  await app.listen(configService.get('PORT', { infer: true }), '0.0.0.0');
}
await bootstrap();
