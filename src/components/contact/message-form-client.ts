/** The Message form on the Contact page; shared behaviour lives in form-client.ts. */
import { setUpAttachments } from './attachments-client';
import { setUpContactForm } from './form-client';

const form = document.querySelector<HTMLFormElement>('[data-message-form]');

if (form) {
  const picker = form.querySelector<HTMLElement>('[data-attachments]');
  setUpContactForm(form, {
    endpoint: '/api/message',
    ...(picker ? { attachments: setUpAttachments(picker) } : {}),
  });

  const message = form.querySelector<HTMLTextAreaElement>('textarea[name="message"]');
  const count = form.querySelector<HTMLElement>('[data-count]');
  message?.addEventListener('input', () => {
    if (count) count.textContent = `${message.value.length} / ${message.maxLength}`;
  });
}
