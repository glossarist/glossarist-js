import { SharedNonVerbalEntity } from './shared-non-verbal-entity.js';
import type { SharedNonVerbalEntityJson } from './shared-non-verbal-entity.js';
import { NonVerbalEntity } from './non-verbal-entity.js';
import { InvalidInputError } from '../errors.js';

/**
 * The formula notation vocabulary — the Plurimath accepted notations
 * (Plurimath::Math::VALID_TYPES, plurimath/plurimath). Mirrors the
 * concept-model FormulaNotation enum
 * (models/concepts/FormulaNotation.lutaml); the concept-model drift
 * validator (exe/check-formula-notation-drift) gates the upstream list.
 * `unitsml` is the UnitsML unit-expression notation (unitsml(...)).
 */
export const FORMULA_NOTATIONS = [
  'omml',
  'html',
  'latex',
  'mathml',
  'unitsml',
  'unicode',
  'asciimath',
  'pma',
  'openmath',
  'content_mathml',
  'lean',
  'metamath',
  'typst',
] as const;

export type FormulaNotation = (typeof FORMULA_NOTATIONS)[number];

/** Localized formula expression, keyed by language code (e.g. { eng: '...' }). */
export type LocalizedExpression = Record<string, string>;

export interface FormulaJson extends SharedNonVerbalEntityJson {
  /**
   * Localized expression map. A bare string is accepted for backward
   * compatibility and normalized to { eng: <string> }.
   */
  expression?: LocalizedExpression | string | null;
  notation?: string | null;
}

export function isFormulaNotation(value: unknown): value is FormulaNotation {
  return typeof value === 'string' && (FORMULA_NOTATIONS as readonly string[]).includes(value);
}

function normalizeExpression(
  value: LocalizedExpression | string | null | undefined,
): LocalizedExpression | null {
  if (value == null) return null;
  if (typeof value === 'string') return value ? { eng: value } : null;
  const out: LocalizedExpression = {};
  for (const [lang, text] of Object.entries(value)) {
    if (typeof text === 'string') out[lang] = text;
  }
  return Object.keys(out).length ? out : null;
}

export class Formula extends SharedNonVerbalEntity {
  readonly expression: LocalizedExpression | null;
  readonly notation: string | null;

  constructor(data: FormulaJson = {}) {
    super(data);
    this.expression = normalizeExpression(data.expression);
    const notation = data.notation ?? null;
    if (notation != null && !isFormulaNotation(notation)) {
      throw new InvalidInputError(
        `Unknown formula notation ${JSON.stringify(notation)} — accepted notations (Plurimath::Math::VALID_TYPES): ${FORMULA_NOTATIONS.join(', ')}`,
      );
    }
    this.notation = notation;
  }

  override rdfClass(): string {
    return 'Formula';
  }

  override toJSON(): FormulaJson {
    const obj = super.toJSON() as FormulaJson;
    if (this.expression != null) obj.expression = { ...this.expression };
    if (this.notation != null) obj.notation = this.notation;
    return obj;
  }

  static override fromJSON(data: FormulaJson): Formula {
    return new Formula(data);
  }
}

NonVerbalEntity.register('formula', Formula);
