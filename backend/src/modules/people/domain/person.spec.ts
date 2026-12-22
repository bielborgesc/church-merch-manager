import { describe, expect, it } from 'vitest';
import { editDistance, findDuplicates, isSimilarName } from './duplicates.js';
import { cleanName, cleanPhone, isValidName, isValidPhone, nameProblem, searchKey } from './person.js';

describe('person fields', () => {
  it('collapses spaces in the name and needs 3 letters', () => {
    expect(cleanName('  Ana   Beatriz  ')).toBe('Ana Beatriz');
    expect(isValidName('Al')).toBe(false);
    expect(isValidName('Ana')).toBe(true);
    expect(isValidName('A1 2')).toBe(false);
  });

  it('keeps only the digits of the phone, with 10 or 11 of them (RN-04)', () => {
    expect(cleanPhone('(00) 99900-1234')).toBe('00999001234');
    expect(cleanPhone('  ')).toBeNull();
    expect(cleanPhone('+55 (00) 99900-1234')).toBe('00999001234');
    expect(cleanPhone('55 00 9990-0123')).toBe('0099900123');
    // Area code 55 exists: 11 digits starting with 55 are a full national number.
    expect(cleanPhone('(55) 99900-1234')).toBe('55999001234');
    // Text without digits is not "no phone": it is an invalid phone.
    expect(cleanPhone('sem telefone')).toBe('');
    expect(cleanPhone(null)).toBeNull();
    expect(isValidPhone('0099900123')).toBe(true);
    expect(isValidPhone('999001234')).toBe(false);
    expect(isValidPhone('550099900123')).toBe(false);
  });

  it('compares names without accents or case', () => {
    expect(searchKey('  JOÃO  Conceição ')).toBe('joao conceicao');
  });
});

describe('isSimilarName (RN-05)', () => {
  it.each([
    ['Ana Beatriz Lima', 'ana beatriz lima'],
    ['Ana Beatriz Lima', 'Ána Beatriz Lima'],
    ['Ana Beatriz Lima', 'Ana Lima'],
    ['Ana Beatriz Lima', 'Ana Beatriz Lina'],
    ['Mateus Carvalho', 'Matheus Carvalho'],
  ])('finds %s similar to %s', (a, b) => {
    expect(isSimilarName(a, b)).toBe(true);
  });

  it.each([
    ['Ana Lima', 'Ana Luz'],
    ['Bruno Souza', 'Camila Souza'],
    ['Ana', 'Ivo'],
  ])('does not mix up %s and %s', (a, b) => {
    expect(isSimilarName(a, b)).toBe(false);
  });

  it('counts edits', () => {
    expect(editDistance('kitten', 'sitting')).toBe(3);
    expect(editDistance('', 'abc')).toBe(3);
  });
});

describe('findDuplicates', () => {
  const people = [
    { id: 'p-1', name: 'Ana Beatriz Lima', phone: '00999001234' },
    { id: 'p-2', name: 'Bruno Souza', phone: null },
  ];

  it('flags the same phone first, then similar names', () => {
    expect(findDuplicates('Outro Nome', '00999001234', people)).toEqual([{ candidate: people[0], reason: 'same_phone' }]);
    expect(findDuplicates('Ana Lima', null, people)).toEqual([{ candidate: people[0], reason: 'similar_name' }]);
    expect(findDuplicates('Carla Dias', '00988887777', people)).toEqual([]);
  });
});

describe('nameProblem', () => {
  it('asks for the full name, or for a shorter one over the limit', () => {
    expect(nameProblem('Ana Souza')).toBeNull();
    expect(nameProblem('Al')).toBe('Escreva o nome completo.');
    expect(nameProblem('A'.repeat(81))).toBe('Use no máximo 80 caracteres.');
  });
});
