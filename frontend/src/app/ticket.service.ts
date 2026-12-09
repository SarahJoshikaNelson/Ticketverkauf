import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface TicketCount {
  count: number;
}

@Injectable({ providedIn: 'root' })
export class TicketService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = 'http://localhost:8080/api/tickets';

  getCount(): Observable<TicketCount> {
    return this.http.get<TicketCount>(this.baseUrl);
  }

  book(): Observable<TicketCount> {
    return this.http.post<TicketCount>(`${this.baseUrl}/book`, {});
  }
}
