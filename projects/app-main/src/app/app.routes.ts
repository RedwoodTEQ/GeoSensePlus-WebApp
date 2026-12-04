import { Routes } from '@angular/router';
import { Dashboard } from "./dashboard/dashboard";
import { StateDirectory } from "./state-directory/state-directory";
import { DataPointPage } from "./data-point-page/data-point-page";
import { ConnectionPage } from "./connection-page/connection-page";

export const routes: Routes = [
  { path: '', redirectTo: '/dashboard', pathMatch: 'full' },
  { path: 'dashboard', component: Dashboard},
  { path: 'state-directory', component: StateDirectory},
  { path: 'connections', component: ConnectionPage},
  { path: 'data-point/:id', component: DataPointPage},
  // lazy: keeps the group-template pages (and the CodeMirror editor they
  // pull in) out of the initial bundle
  { path: 'group-templates', loadComponent: () => import('./group-template-list/group-template-list').then(m => m.GroupTemplateList)},
  { path: 'group-templates/:id', loadComponent: () => import('./group-template/group-template').then(m => m.GroupTemplate)},
  { path: '**', redirectTo: '/dashboard' } // Fallback route
];
