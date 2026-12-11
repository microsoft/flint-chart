import { SLIDES, type SlideDef } from './slides';
import { ANIMATION, ANIMATION_SLIDES } from './animation';

export interface TalkDeckDef {
  id: string;
  title: string;
  /** Where and when it is given, or what it is for. */
  occasion: string;
  slides: SlideDef[];
}

/** Every talk at #/talk/<id>, newest first. */
export const DECKS: TalkDeckDef[] = [
  { id: 'animation', title: ANIMATION.title, occasion: ANIMATION.occasion, slides: ANIMATION_SLIDES },
  { id: 'overview', title: 'Flint: a visualization language for the AI era', occasion: 'The general talk: language, themes, interactions and applications', slides: SLIDES },
];
