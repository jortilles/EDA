import { Type } from '@angular/core';
import { Routes } from '@angular/router';

/**
 * Runtime contract of a login plugin: it replaces the core login page.
 * Only the first registered login plugin is used.
 *
 * The registry file (`login-plugin-registry.ts`) is auto-generated,
 * so this interface only describes the shape produced by `buildOutput` in
 * `scripts/plugin-types/login-plugins.js`.
 */
export interface ILoginPlugin {
    type: string;
    label: string;
    /** Lazy loader of the login page component (used by '' and 'login') */
    loadComponent: () => Promise<Type<any>>;
    /** Extra public routes (no login guard), e.g. sign up or terms pages */
    routes: Routes;
}
