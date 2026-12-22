import type { NestExpressApplication } from '@nestjs/platform-express';
import { api } from './test-app.js';

export interface ItemInput {
  garmentTypeId: string;
  colorId: string;
  size: string;
  kids: boolean;
  forWhom: string | null;
}

export async function createPersonId(app: NestExpressApplication, token: string, name: string): Promise<string> {
  const response = await api(app).post('/people', { name, phone: null, confirmDuplicate: true }, token).expect(201);
  return (response.body as { id: string }).id;
}

export function item(garmentTypeId: string, colorId: string, size = 'M', overrides: Partial<ItemInput> = {}): ItemInput {
  return { garmentTypeId, colorId, size, kids: false, forWhom: null, ...overrides };
}
