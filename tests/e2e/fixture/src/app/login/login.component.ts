import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';

@Component({
  templateUrl: './login.component.html',
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected onSubmit(event: Event, email: string): void {
    event.preventDefault();
    this.auth.signIn(email).subscribe((reply) => {
      localStorage.setItem('token', reply.token);
      this.auth.token.set(reply.token);
      this.router.navigate(['/']);
    });
  }
}
