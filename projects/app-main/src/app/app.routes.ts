import { Routes } from '@angular/router';
import { Dashboard } from "./dashboard/dashboard";
import { StateDirectory } from "./state-directory/state-directory";
import { DataPointPage } from "./data-point-page/data-point-page";

export const routes: Routes = [
  { path: '', redirectTo: '/dashboard', pathMatch: 'full' },
  { path: 'dashboard', component: Dashboard},
  { path: 'state-directory', component: StateDirectory},
  { path: 'data-point/:id', component: DataPointPage},
  { path: '**', redirectTo: '/dashboard' } // Fallback route
];
