import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { InventoryStore } from './inventory.store';
import { inventoryFor, seedOrders } from './testing/seed-data';

describe('InventoryStore', () => {
  let store: InventoryStore;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient()] });
    store = TestBed.inject(InventoryStore);
    store.data.set(inventoryFor(seedOrders()));
  });

  it('matches the prototype remaining counts', () => {
    expect(store.remaining('standing')).toBe(572);
    expect(store.remaining('seated')).toBe(84);
    for (const hall of [0, 1, 2]) expect(store.remaining('seated', hall)).toBe(28);
    expect(store.isOccupied({ hall: 0, table: 1, seat: 1 })).toBe(true);
    expect(store.isOccupied({ hall: 0, table: 4, seat: 1 })).toBe(false);
  });

  it('never goes negative when oversold', () => {
    store.data.update((d) => ({ ...d!, standingReserved: 602 }));
    expect(store.remaining('standing')).toBe(0);
  });

  it('labels seats with hall names', () => {
    expect(store.seatLabel({ hall: 1, table: 4, seat: 2 })).toBe('Spiegelsaal · Tisch 4 · Platz 2');
  });
});
