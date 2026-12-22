export type PersonaId = 'aunty' | 'student' | 'business' | 'grandma' | 'tourist' | 'chef';
export type Hat = 'conical' | 'cap' | 'helmet' | 'bun' | 'none';

export interface Look {
  skin: number;
  shirt: number;
  pants: number;
  hair: number;
  hat: Hat;
  hatColor: number;
  glasses: boolean;
}

export interface Persona {
  id: PersonaId;
  name: string;
  title: string;
  trait: string;
  look: Look;
  patience: number;
  tip: number;
  crashPenalty: number;
  speedLover: boolean;
  lines: { pickup: string[]; crash: string[]; happy: string[]; late: string[]; chatter: string[] };
}

export const PERSONAS: Persona[] = [
  {
    id: 'aunty',
    name: 'Aunty Lan',
    title: 'Street-food vendor',
    trait: 'Chatty. Tips well for a smooth ride.',
    look: { skin: 0xc68a5e, shirt: 0xe07a8f, pants: 0x3a3a46, hair: 0x1d1a18, hat: 'conical', hatColor: 0xe9d8a1, glasses: false },
    patience: 1.1,
    tip: 1.2,
    crashPenalty: 0.5,
    speedLover: false,
    lines: {
      pickup: ['To {place}, dear! My spring rolls are getting cold.', 'Finally! {place}, quick but gentle.'],
      crash: ['Aiyo! My rolls!', 'Careful! I have hot oil in this bag!'],
      happy: ['Here, take extra. And a spring roll!', 'Best driver in the district!'],
      late: ['Too slow! I will walk next time.'],
      chatter: ['My daughter is studying in Bangalore, you know.', 'Prices keep going up, I tell you.'],
    },
  },
  {
    id: 'student',
    name: 'Minh',
    title: 'University student',
    trait: 'Late for an exam. Loves speed, small budget.',
    look: { skin: 0xd9a77a, shirt: 0xffffff, pants: 0x1f3550, hair: 0x15120f, hat: 'none', hatColor: 0x000000, glasses: true },
    patience: 0.8,
    tip: 0.8,
    crashPenalty: 0.75,
    speedLover: true,
    lines: {
      pickup: ['Exam near {place} in ten minutes! Go go go!', 'Bro, {place}, faster please, I overslept!'],
      crash: ['Whoa! That was close!', 'My notes went flying!'],
      happy: ['Made it! You are a legend.', 'Thanks bro, wish me luck!'],
      late: ['I missed the exam... thanks for nothing.'],
      chatter: ['Do you think calculus matters in real life?', 'This is faster than the bus, for sure.'],
    },
  },
  {
    id: 'business',
    name: 'Mr. Hoang',
    title: 'Office manager',
    trait: 'Hates crashes. Pays big for a clean ride.',
    look: { skin: 0xc99568, shirt: 0x4f86c6, pants: 0x222428, hair: 0x2a2420, hat: 'helmet', hatColor: 0x222428, glasses: true },
    patience: 1.0,
    tip: 1.6,
    crashPenalty: 0.35,
    speedLover: false,
    lines: {
      pickup: ['Board meeting at {place}. Do not wrinkle my suit.', '{place}, please. I have a call in a few minutes.'],
      crash: ['Unacceptable!', 'I am writing a complaint about this.'],
      happy: ['Efficient. I respect that.', 'Keep the change. You earned it.'],
      late: ['I am late. You will not see a tip from me.'],
      chatter: ['Quarterly numbers are looking good.', 'Time is money, my friend.'],
    },
  },
  {
    id: 'grandma',
    name: 'Grandma Tu',
    title: 'Retired teacher',
    trait: 'Nervous rider. Crashes hurt double, tips are sweet.',
    look: { skin: 0xc28a62, shirt: 0x9b7cc6, pants: 0x3a3030, hair: 0xd8d4cc, hat: 'bun', hatColor: 0xd8d4cc, glasses: true },
    patience: 1.3,
    tip: 1.3,
    crashPenalty: 0.25,
    speedLover: false,
    lines: {
      pickup: ['{place}, young man. Slowly, my heart!', 'My grandson is waiting at {place}. Drive nicely.'],
      crash: ['Oh my heart!', 'In my day we walked!'],
      happy: ['Such a good boy. Here, for your mother.', 'Safe and sound. Bless you.'],
      late: ['Never mind, I will call my grandson.'],
      chatter: ['I taught half this street to read.', 'This city was all rice fields once.'],
    },
  },
  {
    id: 'tourist',
    name: 'Priya',
    title: 'Backpacker from Pune',
    trait: 'Loves honks and speed. Generous when thrilled.',
    look: { skin: 0xa8714a, shirt: 0xf2c230, pants: 0x2a6f6a, hair: 0x120e0c, hat: 'cap', hatColor: 0xd8433b, glasses: false },
    patience: 1.0,
    tip: 1.4,
    crashPenalty: 0.6,
    speedLover: true,
    lines: {
      pickup: ['This is like Pune traffic but crazier! {place}, let us go!', 'Take me to {place}, I need photos!'],
      crash: ['Arre! Okay, okay, I am fine!', 'That will be a great story at home.'],
      happy: ['Five stars! Posting this on my reel.', 'Bahut badhiya! Here is a big tip.'],
      late: ['I missed the sunset. Not cool.'],
      chatter: ['Honk more! It feels like home.', 'Is it always this hot here?'],
    },
  },
  {
    id: 'chef',
    name: 'Chef Bao',
    title: 'Pho cook',
    trait: 'Carrying a full pot of broth. Do not crash!',
    look: { skin: 0xc68a5e, shirt: 0xf4f1e8, pants: 0x2b2b38, hair: 0x1d1a18, hat: 'cap', hatColor: 0xf4f1e8, glasses: false },
    patience: 0.9,
    tip: 1.5,
    crashPenalty: 0.3,
    speedLover: false,
    lines: {
      pickup: ['Eight hours of broth in this pot. {place}, be gentle!', 'The lunch crowd at {place} is waiting. No spills!'],
      crash: ['The broth! The broth!', 'Half my soup is on the road!'],
      happy: ['Perfect. Come by for a free bowl.', 'Not a single drop spilled. Respect.'],
      late: ['The lunch rush is over. Thanks a lot.'],
      chatter: ['The secret is star anise. Do not tell anyone.', 'Twenty years cooking pho on this corner.'],
    },
  },
];
