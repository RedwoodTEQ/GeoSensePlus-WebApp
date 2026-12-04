import { Routes } from '@angular/router';
import { Dashboard } from "./dashboard/dashboard";
import { DataPointPage } from "./data-point-page/data-point-page";
import { ConnectionPage } from "./connection-page/connection-page";

export const routes: Routes = [
  { path: '', redirectTo: '/dashboard', pathMatch: 'full' },
  { path: 'dashboard', component: Dashboard},
  // lazy: keeps the heavier feature pages (tree + point table + dialogs)
  // out of the initial bundle
  { path: 'state-directory', loadComponent: () => import('./state-directory/state-directory').then(m => m.StateDirectory)},
  { path: 'connections', component: ConnectionPage},
  { path: 'data-point/:id', component: DataPointPage},
  { path: 'group-templates', loadComponent: () => import('./group-template-list/group-template-list').then(m => m.GroupTemplateList)},
  { path: 'group-templates/:id', loadComponent: () => import('./group-template/group-template').then(m => m.GroupTemplate)},
  { path: '**', redirectTo: '/dashboard' } // Fallback route
];
