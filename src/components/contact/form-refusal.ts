/**
 * What a Contact page form says when the server refuses a submission: which fields it marks and
 * the text beside the button. The server names the fields and never sends text, so the copy stays
 * in the page's language.
 */
import type { ErrorCode } from '@/server/responses';

export interface Refusal {
  /** `failed` when the answer is not one of ours, e.g. an error page of the host. */
  code: ErrorCode | 'failed';
  /** Names of the refused fields; empty when the refusal is not about fields. */
  fields: readonly string[];
}

/** Texts for one field, by problem. */
export type FieldErrors = Partial<Record<'missing' | 'short' | 'long' | 'invalid', string>>;

/** Refusals that tell the Visitor nothing they can act on, so they read as `failed`. */
type GeneralFailure = Exclude<
  ErrorCode,
  | 'invalid_input'
  | 'verification_failed'
  | 'rate_limited'
  | 'payload_too_large'
  | 'invalid_attachment'
  | 'slot_unavailable'
>;

/**
 * Texts for the line beside the button. A form has to cover every refusal except the general
 * failures and the ones it passes as `Never` because its route does not give them.
 */
export type FormStatus<Never extends ErrorCode = never> = Record<
  | 'verifying'
  | 'sending'
  | 'failed'
  /** Beside a refused field that has no `invalid` text of its own. */
  | 'refused_field'
  | Exclude<ErrorCode, GeneralFailure | Never>,
  string
>;

/** Any form's texts, as the browser reads them back from the markup. */
export type AnyFormStatus = Partial<Record<keyof FormStatus | ErrorCode, string>>;

export function explainRefusal(
  refusal: Refusal,
  form: {
    /** The form's fields, in the order they appear. */
    names: readonly string[];
    errors: Readonly<Record<string, FieldErrors>>;
    status: AnyFormStatus;
  },
): { status: string; fields: Map<string, string> } {
  const { names, errors, status } = form;
  const fields = new Map(
    names
      .filter((name) => refusal.fields.includes(name))
      .map((name) => [name, errors[name]?.invalid ?? status.refused_field ?? '']),
  );
  // "Check the marked fields" would mislead when the form shows none of the refused ones.
  const unmarked = refusal.code === 'invalid_input' && fields.size === 0;
  const text = unmarked ? undefined : status[refusal.code];
  return { status: text ?? status.failed ?? '', fields };
}

/** Reads the error shape of `errorResponse`; anything else counts as a plain failure. */
export async function readRefusal(response: Response): Promise<Refusal> {
  try {
    const { error } = (await response.json()) as { error: Partial<Refusal> };
    return { code: error.code ?? 'failed', fields: error.fields ?? [] };
  } catch {
    return { code: 'failed', fields: [] };
  }
}
