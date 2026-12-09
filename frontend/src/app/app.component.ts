import { Component } from '@angular/core';
import { TicketCardComponent } from './ticket-card.component';

@Component({
  selector: 'app-root',
  imports: [TicketCardComponent],
  template: `<app-ticket-card />`,
})
export class App {}
