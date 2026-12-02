// Scene locations. Presentation only: maps a level number or screen to a place.
// It never reads game state or the hidden rule. Image files are referenced from
// gates.css (one rule per location, so only the current location's image loads);
// artFile here is metadata for tests and for listing missing artwork.

export type LocationId = 'campfire' | 'library' | 'stone-room' | 'chapel' | 'crypt' | 'clock-tower';

export interface SceneLocation {
  id: LocationId;
  name: string;
  /** Filename in src/gates/assets, or null when the art has not been supplied. */
  artFile: string | null;
  /** The filename we would expect for this location's art. */
  suggestedFile: string;
  /** Which separate transparent figure layers are arranged in this location. */
  figures: { ghost: boolean; skeletonsLeft: boolean; skeletonsRight: boolean };
}

export const LOCATIONS: Record<LocationId, SceneLocation> = {
  campfire: {
    id: 'campfire',
    name: 'Campfire',
    artFile: 'Moonlit Skeletons by Haunted Gates.png',
    suggestedFile: 'Moonlit Skeletons by Haunted Gates.png',
    figures: { ghost: true, skeletonsLeft: false, skeletonsRight: false },
  },
  library: {
    id: 'library',
    name: 'Haunted library',
    artFile: null,
    suggestedFile: 'Moonlit Haunted Library.png',
    figures: { ghost: true, skeletonsLeft: false, skeletonsRight: true },
  },
  'stone-room': {
    id: 'stone-room',
    name: 'Stone room',
    artFile: 'Moonlit Haunted Stone Room.png',
    suggestedFile: 'Moonlit Haunted Stone Room.png',
    figures: { ghost: true, skeletonsLeft: true, skeletonsRight: true },
  },
  chapel: {
    id: 'chapel',
    name: 'Ruined chapel',
    artFile: null,
    suggestedFile: 'Moonlit Ruined Chapel.png',
    figures: { ghost: true, skeletonsLeft: true, skeletonsRight: false },
  },
  crypt: {
    id: 'crypt',
    name: 'Underground crypt',
    artFile: null,
    suggestedFile: 'Moonlit Underground Crypt.png',
    figures: { ghost: true, skeletonsLeft: true, skeletonsRight: true },
  },
  'clock-tower': {
    id: 'clock-tower',
    name: 'Clock tower',
    artFile: null,
    suggestedFile: 'Storm-lit Clock Tower.png',
    figures: { ghost: true, skeletonsLeft: true, skeletonsRight: false },
  },
};

export function locationForLevel(level: number): LocationId {
  const n = Number.isFinite(level) ? Math.min(7, Math.max(1, Math.round(level))) : 1;
  if (n <= 2) return 'stone-room';
  if (n <= 4) return 'chapel';
  if (n <= 6) return 'crypt';
  return 'clock-tower';
}

export function locationForScreen(screen: 'title' | 'practice'): LocationId {
  return screen === 'title' ? 'campfire' : 'library';
}
