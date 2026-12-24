/**
 * Shared behaviour of the Contact page forms (Message and Intro Call booking): inline
 * validation in the page's language, the Turnstile check and sending JSON to an API route, as
 * multipart when files are attached.
 *
 * The markup is the only list of fields: a field is a named control with an error line whose id is
 * the control's id plus `-error`. Copy comes from the form's data attributes, so no text lives in
 * the script.
 */
import { explainRefusal, readRefusal } from './form-refusal';
import type { AnyFormStatus, FieldErrors, Refusal } from './form-refusal';
import { turnstileWidget } from './turnstile-client';

type FieldControl = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

interface Field {
  control: FieldControl;
  errorLine: HTMLElement;
}

export interface ContactFormOptions {
  endpoint: string;
  /** Sent along with the fields, for what the Visitor does not enter themselves. */
  extra?: Record<string, string>;
  /** Runs before the confirmation panel is shown, e.g. to fill in details. */
  onSuccess?(): void;
  /** Runs after a refused submit, before the first refused field receives focus. */
  onRefused?(refusal: Refusal): void;
  /** Files chosen in the form, checked in the browser before anything is sent. */
  attachments?: {
    files(): readonly File[];
    /** Shows the problem with the files, if any, and answers whether they can be sent. */
    validate(): boolean;
    /** Receives focus when the files are what stops the submit. */
    focusTarget: HTMLElement | null;
  };
}

export interface ContactForm {
  validate(name: string): boolean;
}

export function setUpContactForm(form: HTMLFormElement, options: ContactFormOptions): ContactForm {
  const errors = JSON.parse(form.dataset.errors ?? '{}') as Record<string, FieldErrors>;
  const status = JSON.parse(form.dataset.status ?? '{}') as AnyFormStatus;
  const fields = fieldsOf(form);
  const statusText = form.querySelector<HTMLElement>('[data-status-text]');
  const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const sent = form.parentElement?.querySelector<HTMLElement>('[data-sent]');
  const turnstile = turnstileWidget(form.querySelector('[data-turnstile]'), {
    siteKey: form.dataset.siteKey ?? '',
    locale: form.dataset.locale ?? 'de',
  });
  let submitted = false;

  /** What the server refused, by field: the same value would only be refused again. */
  const refused = new Map<string, { value: string | boolean; text: string }>();

  const validate = (name: string): boolean => {
    const field = fields.get(name);
    if (!field) return true;
    const { control, errorLine } = field;
    const refusal = refused.get(name);
    const error =
      errorFor(control, errors[name] ?? {}) ||
      (refusal?.value === valueOf(control) ? refusal.text : '');
    control.setAttribute('aria-invalid', String(Boolean(error)));
    errorLine.textContent = error;
    return !error;
  };

  const setStatus = (text: string, tone: 'info' | 'error' = 'info') => {
    if (!statusText) return;
    statusText.textContent = text;
    statusText.dataset.tone = tone;
  };

  for (const [name, { control }] of fields) {
    if (control.type === 'hidden') continue;
    control.addEventListener('blur', () => validate(name));
    const live = control.type === 'checkbox' || control instanceof HTMLSelectElement;
    control.addEventListener(live ? 'change' : 'input', () => {
      if (submitted || control.getAttribute('aria-invalid') === 'true') validate(name);
    });
  }

  form.addEventListener('focusin', () => turnstile.load(), { once: true });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submit?.getAttribute('aria-busy') === 'true') return;
    submitted = true;

    const invalid = [...fields.keys()].filter((name) => !validate(name));
    const filesValid = options.attachments?.validate() ?? true;
    if (invalid.length > 0 || !filesValid) {
      setStatus(status.invalid_input ?? '', 'error');
      if (invalid.length > 0) focusField(form, fields.get(invalid[0] ?? ''));
      else options.attachments?.focusTarget?.focus();
      return;
    }

    submit?.setAttribute('aria-busy', 'true');
    try {
      setStatus(status.verifying ?? '');
      const token = await turnstile.token();
      setStatus(status.sending ?? '');
      const values = new Map([...fields].map(([name, field]) => [name, valueOf(field.control)]));
      const body = {
        ...options.extra,
        ...Object.fromEntries(values),
        website: String(new FormData(form).get('website') ?? ''),
        locale: form.dataset.locale,
        turnstileToken: token,
      };
      const response = await fetch(options.endpoint, {
        method: 'POST',
        ...request(body, options.attachments?.files() ?? []),
      });
      if (response.ok) {
        options.onSuccess?.();
        showSent(form, sent);
        return;
      }
      const refusal = await readRefusal(response);
      const explained = explainRefusal(refusal, { names: [...fields.keys()], errors, status });
      for (const [name, text] of explained.fields) {
        // The value that was sent, as the Visitor may have changed the field in the meantime.
        refused.set(name, { value: values.get(name) ?? '', text });
        validate(name);
      }
      setStatus(explained.status, 'error');
      turnstile.reset();
      options.onRefused?.(refusal);
      const [first] = explained.fields.keys();
      if (first) focusField(form, fields.get(first));
    } catch {
      setStatus(status.failed ?? '', 'error');
      turnstile.reset();
    } finally {
      submit?.removeAttribute('aria-busy');
    }
  });

  return { validate };
}

/** The form's fields by name, in the order they appear. */
function fieldsOf(form: HTMLFormElement): Map<string, Field> {
  const fields = new Map<string, Field>();
  for (const control of form.elements) {
    if (!isFieldControl(control) || !control.name || !control.id) continue;
    const errorLine = document.getElementById(`${control.id}-error`);
    if (errorLine) fields.set(control.name, { control, errorLine });
  }
  return fields;
}

function isFieldControl(element: Element): element is FieldControl {
  return (
    element instanceof HTMLInputElement ||
    element instanceof HTMLSelectElement ||
    element instanceof HTMLTextAreaElement
  );
}

/** What is sent for a field: whether a checkbox is checked, or the text without outer spaces. */
function valueOf(control: FieldControl): string | boolean {
  return control instanceof HTMLInputElement && control.type === 'checkbox'
    ? control.checked
    : control.value.trim();
}

/** The first problem with a field, in the page's language, or an empty string. */
function errorFor(field: FieldControl, messages: FieldErrors): string {
  if (field instanceof HTMLInputElement && field.type === 'checkbox') {
    return field.checked ? '' : (messages.missing ?? '');
  }
  const value = field.value.trim();
  if (!value) return field.required ? (messages.missing ?? '') : '';
  if ('minLength' in field && field.minLength > 0 && value.length < field.minLength) {
    return messages.short ?? '';
  }
  if ('maxLength' in field && field.maxLength > 0 && value.length > field.maxLength) {
    return messages.long ?? '';
  }
  if (field.type === 'email' && field.validity.typeMismatch) return messages.invalid ?? '';
  if (field.type === 'url' && !/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(value)) {
    return messages.invalid ?? '';
  }
  return '';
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

/** Hidden fields (like a chosen Slot) name the element to focus instead, via `data-focus`. */
function focusField(form: HTMLFormElement, field: Field | undefined): void {
  if (!field) return;
  const { control } = field;
  if (control.type !== 'hidden') {
    control.focus();
    return;
  }
  const selector = control.dataset.focus;
  if (selector) form.querySelector<HTMLElement>(selector)?.focus();
}

function showSent(form: HTMLFormElement, sent: HTMLElement | null | undefined): void {
  form.hidden = true;
  if (!sent) return;
  sent.hidden = false;
  sent.focus();
}
