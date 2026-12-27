import type { Category, Note, Subcategory } from './types.js';

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateCategoryInput(name: string): ValidationResult {
  const errors: string[] = [];
  if (!name || name.trim().length === 0) {
    errors.push('El nombre de la categoría es obligatorio.');
  }
  return { valid: errors.length === 0, errors };
}

export function validateSubcategoryInput(
  name: string,
  categoryId: string,
  categories: Pick<Category, 'id' | '_deleted'>[]
): ValidationResult {
  const errors: string[] = [];
  if (!name || name.trim().length === 0) {
    errors.push('El nombre de la subcategoría es obligatorio.');
  }
  const parent = categories.find((c) => c.id === categoryId && !c._deleted);
  if (!categoryId || !parent) {
    errors.push('La subcategoría debe pertenecer a una categoría existente.');
  }
  return { valid: errors.length === 0, errors };
}

export function validateNoteInput(
  input: { content: string; comment?: string; categoryId: string; subcategoryId: string },
  categories: Pick<Category, 'id' | '_deleted'>[],
  subcategories: Pick<Subcategory, 'id' | 'categoryId' | '_deleted'>[]
): ValidationResult {
  const errors: string[] = [];
  if (!input.content || input.content.trim().length === 0) {
    errors.push('El contenido principal de la nota es obligatorio.');
  }
  const sub = subcategories.find((s) => s.id === input.subcategoryId && !s._deleted);
  if (!input.subcategoryId || !sub) {
    errors.push('Cada nota debe pertenecer obligatoriamente a una subcategoría existente.');
  } else {
    const cat = categories.find((c) => c.id === sub.categoryId && !c._deleted);
    if (!cat) {
      errors.push('La categoría padre de la subcategoría no existe.');
    } else if (input.categoryId && input.categoryId !== sub.categoryId) {
      errors.push('La categoría de la nota debe coincidir con la categoría de su subcategoría.');
    }
  }
  return { valid: errors.length === 0, errors };
}

export function resolveNoteCategoryId(
  subcategoryId: string,
  subcategories: Pick<Subcategory, 'id' | 'categoryId' | '_deleted'>[]
): string | null {
  const sub = subcategories.find((s) => s.id === subcategoryId && !s._deleted);
  return sub ? sub.categoryId : null;
}

export function normalizeNoteText(raw: string): string {
  // Preserve internal spaces verbatim; only trim outer delimiter padding if requested by caller.
  return raw.replace(/\r\n/g, '\n');
}

export function filterActive<T extends { _deleted: boolean }>(items: T[]): T[] {
  return items.filter((i) => !i._deleted);
}

export function getSubcategoriesForCategory(
  subcategories: Subcategory[],
  categoryId: string | null
): Subcategory[] {
  const active = filterActive(subcategories);
  if (!categoryId) return active;
  return active.filter((s) => s.categoryId === categoryId);
}

export function getNotesForHierarchy(
  notes: Note[],
  categoryId: string | null,
  subcategoryId: string | null
): Note[] {
  let active = filterActive(notes);
  if (subcategoryId) {
    active = active.filter((n) => n.subcategoryId === subcategoryId);
  } else if (categoryId) {
    active = active.filter((n) => n.categoryId === categoryId);
  }
  return active;
}
