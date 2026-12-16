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
    expect(store.occupiedAt(0, 1)).toBe(2);
    expect(store.freeAt(0, 1)).toBe(6);
    expect(store.freeAt(0, 4)).toBe(8);
    expect(store.freeAt(0, 99)).toBe(0);
  });

  it('never goes negative when oversold', () => {
    store.data.update((d) => ({ ...d!, standingReserved: 602 }));
    expect(store.remaining('standing')).toBe(0);
  });

  it('labels seats per table with hall names', () => {
    expect(store.tableSeatsLabel({ hall: 1, table: 4, qty: 1 })).toBe('Spiegelsaal · Tisch 4 · 1 Platz');
    expect(
      store.seatLabels([
        { hall: 1, table: 4, seat: 2 },
        { hall: 1, table: 4, seat: 7 },
        { hall: 0, table: 2, seat: 1 },
      ]),
    ).toEqual(['Spiegelsaal · Tisch 4 · 2 Plätze', 'Festsaal · Tisch 2 · 1 Platz']);
  });
});
