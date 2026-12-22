import { z } from 'zod';
import { isIsoDate } from '../domain/calendar.js';

/** Reusable request pieces, with the messages the screens show. */

export const isoDate = (message = 'Use uma data válida.') => z.string().refine(isIsoDate, message);

export const optionalNote = (max: number, message = `Use até ${max} caracteres.`) =>
  z
    .string()
    .max(max, message)
    .nullish()
    .transform((value) => {
      const trimmed = value?.trim() ?? '';
      return trimmed === '' ? null : trimmed;
    });

export const uuid = (message = 'Valor inválido.') => z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, message).transform((id) => id.toLowerCase());

export const cents = z.number().int('Use um valor em centavos.').min(-2_000_000_000).max(2_000_000_000);
