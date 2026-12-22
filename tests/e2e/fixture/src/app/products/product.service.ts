import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { API } from '../api';

export interface Product { id: string; title: string }

@Injectable({ providedIn: 'root' })
export class ProductService {
  private readonly http = inject(HttpClient);

  list(keyword: string) {
    return this.http.get<Product[]>(`${API}/products`, { params: { keyword } });
  }
}
