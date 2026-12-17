---
name: angular-testing
description: Testing Angular apps (TestBed, Vitest/Jasmine, HttpTestingController, router, component harnesses, Playwright E2E). Use when writing or fixing tests.
---
# Angular testing
- Follow the project's runner (Vitest in new CLI apps, otherwise Jasmine/Karma); do not swap it.
- Test behavior through the DOM and public inputs/outputs, not private members.
- Cover loading, error, empty and success states.
- Use `provideHttpClientTesting` + `HttpTestingController`; verify there are no outstanding requests.
- Use `ComponentFixture` with `await fixture.whenStable()`; set signal inputs via `fixture.componentRef.setInput()`.
- Use CDK component harnesses for Material/CDK widgets.
- Mock only external boundaries (HTTP, storage, time), not the unit's own collaborators by default.
- E2E with Playwright for critical user journeys only; use role/label locators.
- Add axe-core checks to key pages.
