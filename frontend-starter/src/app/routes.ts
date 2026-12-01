import { Routes } from '@angular/router';
import { authGuard } from './shared/guards/auth.guard';
import { LoginPageComponent } from './components/login-page/login-page';
import { ProfilePageComponent } from './components/profile-page/profile-page';
import { PlaylistsPageComponent } from './components/playlists-page/playlists-page';
import { RegisterPageComponent } from './components/register-page/register-page';
import { LibraryPageComponent } from './components/library-page/library-page';
import { SearchResultsPageComponent } from './components/search-results-page/search-results-page';
import { PublicProfilePageComponent } from './components/public-profile-page/public-profile-page';
import { PublicPlaylistPageComponent } from './components/public-playlist-page/public-playlist-page';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'library' },
  { path: 'login', component: LoginPageComponent },
  { path: 'register', component: RegisterPageComponent },
  { path: 'profile', component: ProfilePageComponent, canActivate: [authGuard] },
  { path: 'profiles/:id', component: PublicProfilePageComponent, canActivate: [authGuard] },
  { path: 'playlists/:id', component: PublicPlaylistPageComponent, canActivate: [authGuard] },
  { path: 'playlists', component: PlaylistsPageComponent, canActivate: [authGuard] },
  { path: 'search', component: SearchResultsPageComponent, canActivate: [authGuard] },
  { path: 'library', component: LibraryPageComponent, canActivate: [authGuard], data: { keepAlive: true } },
  { path: 'tracks', pathMatch: 'full', redirectTo: 'library' },
  { path: '**', redirectTo: 'library' },
];
