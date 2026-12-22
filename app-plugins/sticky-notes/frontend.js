// Sticky notes: plain notes on the project-home board and the handout that
// gives them out. The board itself is core (ui/js/notes-board.js), shared
// with Reminders.
import { activateBoard } from '/js/notes-board.js';

export const activate = context => activateBoard(context, 'notes');
