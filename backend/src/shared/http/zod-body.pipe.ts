import type { PipeTransform } from '@nestjs/common';
import { z } from 'zod';
import { ValidationError } from '../domain/domain-error.js';
import { findNullCharacters } from './control-characters.js';

const NUL_MESSAGE = 'Tem um caractere inválido. Apague e digite de novo.';

// Messages reach the user. A check without its own message says this, in Portuguese,
// instead of zod's technical English.
z.config({ customError: () => 'Valor inválido.' });

/**
 * Validates and parses a request part with a zod schema. Text with a NUL character
 * is refused first. Unknown keys are dropped;
 * each invalid field gets one message, keyed by its dotted path ("pix.key").
 */
export class ZodPipe<Schema extends z.ZodType> implements PipeTransform<unknown, z.infer<Schema>> {
  constructor(private readonly schema: Schema) {}

  transform(value: unknown): z.infer<Schema> {
    // Every text field of every route passes here, so NUL is refused in one place.
    const withNul = findNullCharacters(value);
    if (withNul.length > 0) throw new ValidationError(Object.fromEntries(withNul.map((path) => [path, NUL_MESSAGE])));
    const result = this.schema.safeParse(value ?? {});
    if (result.success) return result.data;
    const fields: Record<string, string> = {};
    for (const issue of result.error.issues) {
      const path = issue.path.map(String).join('.') || 'body';
      fields[path] ??= issue.message;
    }
    throw new ValidationError(fields);
  }
}
