import 'dotenv/config';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  const port = process.env.PORT ?? 3000;
  await app.listen(port);
  Logger.log(`Access Control Service listening on port ${port}`, 'Bootstrap');
  Logger.log(`Seed info: GET http://localhost:${port}/v1/seed-info`, 'Bootstrap');
}
bootstrap();
