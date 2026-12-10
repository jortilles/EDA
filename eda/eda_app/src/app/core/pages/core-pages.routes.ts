import { Routes } from '@angular/router';

// Components
import { PageNotFoundComponent } from './404/page-not-found.component';
import { ConditionsComponent } from './conditions/conditions.component';
import { AnonymousLoginComponent } from '../../module/pages/anonimous-login/anonymous-login.component';

// Guards
import { LoginGuardGuard } from '../../services/guards/login-guard.guard'
import { pagesRoutes } from 'app/module/pages/pages.routes';

// Plugins (LOGIN_PLUGINS is automatically generated during build, see scripts/generate-plugins.js)
import { LOGIN_PLUGINS } from 'app/plugins/login-plugins/login-plugin-registry';

// A login plugin replaces the core login page and may add public routes (sign up, terms...)
const loginPlugin = LOGIN_PLUGINS[0];
const loadLogin = loginPlugin?.loadComponent ?? (() => import('./login/login.component').then(c => c.LoginComponent));

export const coreRoutes: Routes = [
    { path: '', loadComponent: loadLogin },
    { path: 'login', loadComponent: loadLogin },
    ...(loginPlugin?.routes ?? []),
    {path: 'portal',loadComponent: () => import('./customized-dashboard/customized-dashboard.component').then(c => c.CustomizedDashboardComponent)},
    { path: 'conditions', component: ConditionsComponent },
    { path: 'public/:dashboardID', component: AnonymousLoginComponent },
    // Internal v2 routes protected by the guard
    {
        path: '',
        canActivate: [LoginGuardGuard],
        children: pagesRoutes
    },
    { path: '**', component: PageNotFoundComponent }
];
