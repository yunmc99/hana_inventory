/** A place on a page, each number between 0 and 1. */
export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Words that stand together on a page. The point is their middle, in pixels of the upright page. */
export interface Word {
  t: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** In radians. A line that sinks to the right is above zero. */
  tilt: number;
  /** 0 to 1. A word that a program wrote into a PDF is 1. */
  sure: number;
}

export type PhotoProblem = 'blurry' | 'dark';

export interface PhotoAdded {
  photoId: string;
  width: number;
  height: number;
  problem: PhotoProblem | null;
  /** Where it is blurry. */
  area: Area | null;
}

export interface PdfAdded {
  pdfId: string;
  pages: number;
  hasText: boolean;
}
