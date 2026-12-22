import { computed, inject, Injectable } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { HttpClient } from '@angular/common/http';
import { tap } from 'rxjs';
import { API } from '../api';
import { AuthService } from '../auth/auth.service';

@Injectable({ providedIn: 'root' })
export class CartService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  private readonly cart = rxResource({
    params: () => this.auth.token(),
    stream: () => this.http.get<{ count: number }>(`${API}/cart`),
  });
  readonly count = computed(() => this.cart.value()?.count ?? 0);

  add(id: string) {
    return this.http
      .post(`${API}/cart`, { id })
      .pipe(tap(() => this.cart.reload()));
  }
}
