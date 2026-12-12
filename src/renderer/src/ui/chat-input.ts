/** Single-line text field pinned to the bottom of the window. Enter sends, Esc (or losing focus) closes. */
export class ChatInput {
  private readonly input: HTMLInputElement;
  private submitCb: (text: string) => void = () => {};
  private closeCb: (submitted: boolean) => void = () => {};

  constructor(root: HTMLElement) {
    this.input = document.createElement('input');
    this.input.type = 'text';
    this.input.className = 'chat-input';
    this.input.placeholder = 'Say something...';
    this.input.autocomplete = 'off';
    this.input.spellcheck = false;
    this.input.hidden = true;
    root.appendChild(this.input);

    this.input.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        const text = this.input.value.trim();
        if (text === '') return;
        this.close(true);
        this.submitCb(text);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.close();
      }
    });
    // Clicking away must not leave the whole window catching the mouse.
    this.input.addEventListener('blur', () => this.close());
  }

  get isOpen(): boolean {
    return !this.input.hidden;
  }

  open(): void {
    this.input.value = '';
    this.input.hidden = false;
    this.input.focus();
  }

  close(submitted = false): void {
    if (this.input.hidden) return;
    this.input.hidden = true;
    this.input.value = '';
    this.closeCb(submitted);
  }

  onSubmit(cb: (text: string) => void): void {
    this.submitCb = cb;
  }

  /** Called when the field closes; `submitted` is true when it closed because Enter sent the text. */
  onClose(cb: (submitted: boolean) => void): void {
    this.closeCb = cb;
  }
}
