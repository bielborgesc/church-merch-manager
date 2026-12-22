import { Logger, type INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';

/** Boots the application without HTTP, runs the command and exits with its status. */
export async function runCommand(command: (app: INestApplicationContext) => Promise<void>): Promise<void> {
  const logger = new Logger('cli');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    await command(app);
  } catch (error) {
    logger.error(error instanceof Error ? error.message : 'Unknown error');
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}
