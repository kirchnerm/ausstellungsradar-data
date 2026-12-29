export type VenueType = 'M' | 'G' | 'A';

export interface ListItem {
  sourceId: string;
  rawTitle: string;
  teaser: string;
  detailUrl: string;
  imageId?: string;
}

export interface ParsedTitle {
  title: string;
  start: string; // YYYY-MM-DD
  end: string;
  venueName: string;
}

export interface Address {
  name: string;
  street?: string;
  zip?: string;
  city?: string;
  phone?: string;
  website?: string;
}

export interface DetailData {
  paragraphs: string[];
  address?: Address;
  imageId?: string;
  imageCredit?: string;
}

export interface Venue {
  id: string;
  name: string;
  type: VenueType;
  street?: string;
  zip?: string;
  city?: string;
  phone?: string;
  website?: string;
  lat?: number;
  lng?: number;
  /** Öffnungszeiten je Wochentag (Montag zuerst) als [von, bis] im Format HH:MM; fehlt, wenn unbekannt. */
  hours?: Week;
}

export type Week = [string, string][][];

export interface ExhibitionImage {
  thumb: string;
  full: string;
  credit?: string;
}

export interface Exhibition {
  id: string;
  title: string;
  start: string;
  end: string;
  venueId: string;
  teaser: string;
  paragraphs: string[];
  image?: ExhibitionImage;
  sourceUrl: string;
  firstSeen: string;
}

export type SourceId = 'kf' | 'mu' | 'gf';

/** Noch zu ladendes Bild; `key` unterscheidet Bildfassungen im Dateinamen. */
export interface ImageSource { url: string; key: string; credit?: string }

/** Ausstellung, wie eine Quelle sie liefert – vor dem Abgleich mit den anderen Quellen. */
export interface Candidate extends Omit<Exhibition, 'firstSeen' | 'image'> {
  source: SourceId;
  imageSrc?: ImageSource;
  /** Fertiges Bild, wenn der Eintrag vom Vortag übernommen wurde. */
  image?: ExhibitionImage;
}

export interface SourceResult {
  candidates: Candidate[];
  venues: Record<string, Venue>;
  /** Öffnungszeiten im OSM-Format je Ort, soweit die Quelle sie nennt. */
  hours: Record<string, string>;
}

export interface Feed {
  version: 1;
  generatedAt: string;
  venues: Record<string, Venue>;
  exhibitions: Exhibition[];
}

/** `osm`: OSM-Objekt mit opening_hours ("node/123"); `hours`: Öffnungszeiten im OSM-Format, gehen `osm` vor. */
export type VenueOverride = Partial<Omit<Venue, 'hours'>> & { osm?: string; hours?: string };

export interface Overrides {
  venues?: Record<string, VenueOverride>;
  aliases?: Record<string, string>;
}

export interface LatLng { lat: number; lng: number }
export type VenueCache = Record<string, LatLng | { failed: string }>;
export type HoursCache = Record<string, { fetched: string; opening_hours?: string }>;

export interface CategoryLink { url: string; name: string; type: VenueType }
