/**
 * Copy buttons on the Connect page: `data-copy` holds the text, `data-copied` and
 * `data-not-copied` the label shown for a moment after a click. The page's live region announces it, so screen readers hear it too.
 */
const SHOWN_MS = 2000;

setUpCopyButtons(document.querySelector<HTMLElement>('[data-copy-status]'));

function setUpCopyButtons(announcer: HTMLElement | null): void {
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-copy]')) {
    const label = button.querySelector<HTMLElement>('[data-copy-label]');
    const idle = label?.textContent ?? '';
    let timer: number | undefined;

    const show = (state: 'copied' | 'failed', text: string, announced: string) => {
      if (label) label.textContent = text;
      if (announcer) announcer.textContent = announced;
      button.dataset.state = state;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (label) label.textContent = idle;
        delete button.dataset.state;
      }, SHOWN_MS);
    };

    button.addEventListener('click', async () => {
      const { copy = '', copied = '', notCopied = '', copyFailed = '' } = button.dataset;
      try {
        await navigator.clipboard.writeText(copy);
      } catch {
        // Without clipboard access the text stays visible next to the button to copy by hand.
        show('failed', notCopied, copyFailed);
        return;
      }
      show('copied', copied, copied);
    });
  }
}
