import { Component, input, output } from '@angular/core';
import { Product } from './product.service';

@Component({
  selector: 'app-product-card',
  templateUrl: './product-card.component.html',
})
export class ProductCard {
  readonly product = input.required<Product>();
  readonly addToCart = output<string>();
}
