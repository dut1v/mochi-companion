export class ListenBadge {
  private readonly el: HTMLDivElement;

  constructor(root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'listen-badge';
    this.el.textContent = 'listening…';
    this.el.hidden = true;
    root.appendChild(this.el);
  }

  set(on: boolean): void {
    this.el.hidden = !on;
  }
}
