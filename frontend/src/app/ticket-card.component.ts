import { Component, OnInit, inject, signal } from '@angular/core';
import { TicketService } from './ticket.service';

@Component({
  selector: 'app-ticket-card',
  template: `
    <div class="wrapper">
      <div class="card">
        <button
          class="book-btn"
          (click)="book()"
          [disabled]="loading()"
          aria-label="Book ticket"
        >
          +
        </button>
      </div>

      <p class="count">Tickets booked: {{ count() ?? '…' }}</p>

      @if (error()) {
        <p class="error">{{ error() }}</p>
      }
    </div>
  `,
  styles: `
    .wrapper {
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 1.5rem;
      background: #f4f5f7;
      font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
    }
    .card {
      width: 260px;
      height: 260px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #fff;
      border-radius: 24px;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.08);
    }
    .book-btn {
      width: 120px;
      height: 120px;
      border: none;
      border-radius: 50%;
      background: #3b5bdb;
      color: #fff;
      font-size: 4rem;
      line-height: 1;
      cursor: pointer;
      transition: transform 0.15s ease, background 0.15s ease;
    }
    .book-btn:hover:not(:disabled) {
      background: #2f4ac0;
      transform: scale(1.05);
    }
    .book-btn:active:not(:disabled) {
      transform: scale(0.97);
    }
    .book-btn:disabled {
      opacity: 0.6;
      cursor: wait;
    }
    .count {
      margin: 0;
      font-size: 1.25rem;
      color: #333;
    }
    .error {
      margin: 0;
      color: #c92a2a;
      font-size: 0.9rem;
    }
  `,
})
export class TicketCardComponent implements OnInit {
  private readonly tickets = inject(TicketService);

  count = signal<number | null>(null);
  loading = signal(false);
  error = signal<string | null>(null);

  ngOnInit(): void {
    this.tickets.getCount().subscribe({
      next: (res) => this.count.set(res.count),
      error: () => this.error.set('Could not reach the backend (is Quarkus running on :8080?)'),
    });
  }

  book(): void {
    this.loading.set(true);
    this.error.set(null);
    this.tickets.book().subscribe({
      next: (res) => {
        this.count.set(res.count);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Booking failed');
        this.loading.set(false);
      },
    });
  }
}
