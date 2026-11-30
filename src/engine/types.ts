// Outside facts the engine uses, as the lookup API returns them.

export interface ArtistMeta { country: string | null; city: string | null; tags: string[] }
export interface TrackMeta { preview: string | null; year: number | null; art: string | null; deezer?: number }
/** An artist on Last.fm: listeners (how known they are) and top tags. */
export interface ArtistPop { l: number; tags: string[] }
/** An official music video on YouTube, and where in it to start playing. */
export interface YtVideo { id: string; start: number }
