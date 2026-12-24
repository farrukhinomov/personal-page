/**
 * Sends one submission of a Contact page form: bot check, request and the server's answer. What is
 * sent is fixed when the Visitor submits, so nothing they change while it is on its way can get
 * into the request or into the confirmation.
 */
import type { BotCheck } from './bot-check';
import { readRefusal, type Refusal } from './form-refusal';

export type FieldValues = ReadonlyMap<string, string | boolean>;

export interface Submission {
  endpoint: string;
  /** The form's fields by name. */
  values: FieldValues;
  /** Sent along, for what the Visitor does not enter themselves. */
  extra: Readonly<Record<string, unknown>>;
  files: readonly File[];
}

export interface SubmissionServices {
  botCheck: Pick<BotCheck, 'token' | 'reset'>;
  /** Told what is being waited for, to show it. */
  onProgress(step: 'verifying' | 'sending'): void;
  fetch?: typeof fetch;
}

/** The refusal, or undefined once the server has accepted the submission. Never throws. */
export async function sendSubmission(
  { endpoint, values, extra, files }: Submission,
  { botCheck, onProgress, fetch: fetcher = fetch }: SubmissionServices,
): Promise<Refusal | undefined> {
  const refusal = await attempt();
  // The token is used up, so the next try needs a new check.
  if (refusal) botCheck.reset();
  return refusal;

  async function attempt(): Promise<Refusal | undefined> {
    try {
      onProgress('verifying');
      const turnstileToken = await botCheck.token();
      onProgress('sending');
      const body = { ...extra, ...Object.fromEntries(values), turnstileToken };
      const response = await fetcher(endpoint, { method: 'POST', ...request(body, files) });
      return response.ok ? undefined : await readRefusal(response);
    } catch {
      return { code: 'failed', fields: [] };
    }
  }
}

/** JSON on its own, or with files as multipart: the same JSON in `json`, the files beside it. */
function request(body: Record<string, unknown>, files: readonly File[]): RequestInit {
  if (files.length === 0) {
    return { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
  }
  const multipart = new FormData();
  multipart.append('json', JSON.stringify(body));
  for (const file of files) multipart.append('attachments', file, file.name);
  return { body: multipart };
}
