// Reminders: notes with a due time on the project-home board, and the New
// reminder button. The board is core (ui/js/notes-board.js), so reminders
// show whether or not Sticky notes is on.
import { activateBoard } from '/js/notes-board.js';

export const activate = context => activateBoard(context, 'reminders');
