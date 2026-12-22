import { computed, inject, Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { API } from '../api';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  readonly token = signal(localStorage.getItem('token') ?? undefined);
  readonly isLoggedIn = computed(() => this.token() !== undefined);

  signIn(email: string) {
    return this.http.post<{ token: string }>(`${API}/auth/signin`, { email });
  }
}
