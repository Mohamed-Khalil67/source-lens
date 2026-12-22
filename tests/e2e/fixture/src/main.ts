import { bootstrapApplication } from '@angular/platform-browser';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { App } from './app/app.component';
import { ProductList } from './app/products/product-list.component';
import { Login } from './app/login/login.component';

bootstrapApplication(App, {
  providers: [provideHttpClient(), provideRouter([{ path: '', component: ProductList }, { path: 'login', component: Login }])],
}).catch((error) => console.error(error));
