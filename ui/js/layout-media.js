// Orc's phone layout: a narrow window, or a touch screen too short for the
// desktop shell, such as a phone on its side. A laptop window is never
// short and touch at once, so it keeps the desktop shell at any height.
// Stylesheets spell out the same queries, since CSS has no named media
// queries; tests/test-layout-media.js keeps them in step.
export const PHONE_MEDIA = '(max-width: 700px), (max-height: 500px) and (pointer: coarse)';
export const DESKTOP_MEDIA = '(min-width: 701px) and (min-height: 501px), (min-width: 701px) and (pointer: fine), (min-width: 701px) and (pointer: none)';
// Below this the side panel is a sheet over the run column.
export const SHEET_MEDIA = '(max-width: 900px), (max-height: 500px) and (pointer: coarse)';
