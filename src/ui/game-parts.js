// Which game parts are shown (OUR DESIGN, Elia 15.12): Settings > Keep it simple lets each person hide drachmas, quests, streak and level.
// Hiding changes only what is drawn: points, drachmas, quests and the streak keep counting underneath.
import { getSettings } from './storage.js';

/** part: 'Drachmas' | 'Quests' | 'Streak' | 'Level' */
export const shows = (part) => getSettings()[`show${part}`] !== false;
