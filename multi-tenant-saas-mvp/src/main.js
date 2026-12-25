import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  for (const key of ['DATABASE_URL', 'ADMIN_DATABASE_URL', 'REDIS_URL', 'JWT_SECRET', 'PLATFORM_API_KEY']) {
    if (!process.env[key]) throw new Error(`缺少环境变量 ${key}`);
  }
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  await app.listen(process.env.PORT || 3000, '0.0.0.0');
  console.log(`listening on ${await app.getUrl()}`);
}

bootstrap().catch((e) => { console.error(e); process.exit(1); });
