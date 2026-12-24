import type { Track } from '../levels';

interface Piece {
  /** A file in public/audio/music. */
  file: string;
  /** After how many seconds the music is back where it began. The file has to go on for a third of a second or more. */
  loop: number;
  /** Decibels that make it as loud as the others. */
  trim: number;
  /** How many semitones the zither goes up to fit. */
  key: number;
  title: string;
  /** Who made it, in the words that the artist asks for. */
  credit: string;
  source: string;
}

/** The music of every mood. To exchange a piece, put its file into public/audio/music and change its line. */
export const PIECES = {
  golden: { file: 'something-elated.mp3', loop: 109.0909, trim: 0, key: 3, title: 'Something Elated', credit: '"Something Elated" by Broke For Free (brokeforfree.bandcamp.com), CC BY 4.0. Changed: cut to a loop.', source: 'https://brokeforfree.bandcamp.com/album/something-ep' },
  morning: { file: 'water-in-the-creek.mp3', loop: 98.6917, trim: 0, key: 5, title: 'Water in the Creek', credit: 'Music - "Water in the Creek (Instrumental Version)" by Josh Woodward. Free download: https://www.joshwoodward.com/ (CC BY 4.0). Changed: cut to a loop.', source: 'https://www.joshwoodward.com/song/WaterInTheCreek' },
  busy: { file: 'west-in-africa.mp3', loop: 124.1379, trim: 0, key: 1, title: 'West in Africa', credit: '"West in Africa" by John Bartmann (CC0 1.0). Changed: cut to a loop.', source: 'https://freemusicarchive.org/music/John_Bartmann/Public_Domain_Soundtrack_Music_Album_One/west-in-africa/' },
  rain: { file: 'solecism.mp3', loop: 91.7197, trim: 0, key: 3, title: 'Solecism', credit: "'Solecism' by Scott Buckley - released under CC-BY 4.0. www.scottbuckley.com.au. Changed: cut to a loop.", source: 'https://www.scottbuckley.com.au/library/solecism/' },
  night: { file: 'night-owl.mp3', loop: 104.1861, trim: 0, key: 3, title: 'Night Owl', credit: '"Night Owl" by Broke For Free (brokeforfree.bandcamp.com), CC BY 4.0. Changed: cut to a loop.', source: 'https://brokeforfree.bandcamp.com/album/directionless-ep' },
  storm: { file: 'nightfall.mp3', loop: 95.991, trim: 0, key: 4, title: 'Nightfall', credit: "'Nightfall' by Scott Buckley - released under CC-BY 4.0. www.scottbuckley.com.au. Changed: cut to a loop.", source: 'https://www.scottbuckley.com.au/library/nightfall/' },
} satisfies Record<string, Piece>;

export type Theme = keyof typeof PIECES;

/** What plays on the start screen and during every shift. */
export const THEMES: Record<Track | 'home', Theme> = {
  home: 'golden',
  sunset: 'golden',
  morning: 'morning',
  flowers: 'morning',
  noon: 'busy',
  festival: 'busy',
  match: 'busy',
  monsoon: 'rain',
  blackout: 'rain',
  night: 'night',
  storm: 'storm',
};
