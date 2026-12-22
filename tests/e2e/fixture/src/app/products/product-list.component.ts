import { Component, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { CartService } from '../cart/cart.service';
import { ProductCard } from './product-card.component';
import { ProductService } from './product.service';

@Component({
  imports: [ProductCard],
  templateUrl: './product-list.component.html',
})
export class ProductList {
  private readonly products = inject(ProductService);
  private readonly cart = inject(CartService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly keyword = signal('');
  protected readonly list = rxResource({
    params: () => this.keyword(),
    stream: ({ params }) => this.products.list(params),
  });

  protected onAddToCart(id: string): void {
    if (!this.auth.isLoggedIn()) {
      console.warn('[cart] sign in first');
      this.router.navigate(['/login']);
      return;
    }
    console.log('[cart] add', id);
    this.cart.add(id).subscribe({ error: () => {} });
  }
}
