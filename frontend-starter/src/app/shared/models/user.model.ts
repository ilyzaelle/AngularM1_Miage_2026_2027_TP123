/** Public user data returned by the API. */
export type ChladniQuality = 'minimal' | 'low' | 'high' | 'ultra';
export type ChladniGrainPreset = 'kitchen-salt' | 'fine-sand' | 'glass-beads' | 'crushed-salt';
export type ChladniEquation = 'quarter' | 'canvas';
export type LibraryVisibility = 'private' | 'public';

export interface User {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  libraryVisibility: LibraryVisibility;
  chladniQuality: ChladniQuality;
  chladniGrainPreset: ChladniGrainPreset;
  chladniGrainDensity: number;
  chladniEquation: ChladniEquation;
  eqGains: number[];
}
