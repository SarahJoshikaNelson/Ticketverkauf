import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly message = signal('');
  readonly visible = signal(false);
  private timeout?: ReturnType<typeof setTimeout>;

  show(message: string): void {
    this.message.set(message);
    this.visible.set(true);
    clearTimeout(this.timeout);
    this.timeout = setTimeout(() => this.visible.set(false), 4200);
  }
}
