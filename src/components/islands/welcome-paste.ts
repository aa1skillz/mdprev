export async function finishWelcomePaste(
  pending: Promise<string | undefined>, button: HTMLButtonElement, valid: () => boolean,
  enter: (text: string | undefined) => void,
) {
  const text = await pending;
  if (!button.isConnected || !valid()) return;
  if (text !== '') {
    enter(text);
    return;
  }
  const status = button.closest('.welcome')?.querySelector('.wc-paste-status');
  if (status) status.textContent = 'No text on the clipboard.';
  button.focus({ preventScroll: true });
}
