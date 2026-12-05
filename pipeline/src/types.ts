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
}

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

export interface Feed {
  version: 1;
  generatedAt: string;
  venues: Record<string, Venue>;
  exhibitions: Exhibition[];
}

export interface Overrides {
  venues?: Record<string, Partial<Venue>>;
  aliases?: Record<string, string>;
}

export interface LatLng { lat: number; lng: number }
export type VenueCache = Record<string, LatLng | { failed: string }>;

export interface CategoryLink { url: string; name: string; type: VenueType }
