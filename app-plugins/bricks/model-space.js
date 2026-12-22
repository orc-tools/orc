// The offline studio and the Home camera use the same stud dimensions.
// Integer (x, z) coordinates sit at the center of each floor stud.
export const stud = 24;
export const depth = .45;
export const stationFrame = { width: 10, top: 5.5, bottom: 2.2 };
export const floorPeriod = 6;
export const floorPhase = { x: 0, y: .5 };
export const roomPhoto = {
  wallWidth: 856, wallHeight: 242, wingWidth: 340,
  top: 152, horizon: 494, bottom: 627,
  // How much wall the furniture hides, from the floor line and the pane's edges.
  wallCourses: 8, bench: { width: 187, height: 249 }, shelves: { width: 158, height: 269 },
};
export const landmarkCells = ['bricks', 'rover', 'plane', 'arch', 'rack', 'cart', 'kiosk', 'lamp', 'wall', 'crates'];
export const jobMeta = {
  hammer: { label: 'Workbench', line: 'Building brick by brick' },
  desk:   { label: 'Terminal', line: 'Running the build console' },
  press:  { label: 'Brick press', line: 'Molding fresh studs' },
  sort:   { label: 'Parts sorter', line: 'Checking clutch & color' },
  draft:  { label: 'Drafting table', line: 'Sketching the blueprint' },
  brew:   { label: 'Espresso bar', line: 'Pouring workshop fuel' },
};
export const workRows = [
  { job: 'hammer', facing: 'E' },
  { job: 'desk',   facing: 'E' },
  { job: 'press',  facing: 'E' },
  { job: 'sort',   facing: 'E' },
  { job: 'draft',  facing: 'E' },
  { job: 'brew',   facing: 'S' },
  { job: 'hammer', facing: 'S' },
  { job: 'desk',   facing: 'S' },
];
export const walkJobs = ['hammer', 'desk', 'press', 'sort', 'draft', 'brew'];
export const walkFacings = ['E', 'S'];
// The part of the station frame that each orc sheet's cell keeps:
// left, top, width and height in studs.
export const spriteCrop = { work: [2.2, .7, 7.4, 7], walk: [2.6, .8, 5.6, 6] };
// Where each working orc's boots are, in studs east and south of its station.
export const orcStands = {
  hammer: { E: [.19, -.708], S: [-.303, -.404] },
  desk:   { E: [.575, -.161], S: [-.211, .555] },
  press:  { E: [.798, -.315] },
  sort:   { E: [.815, -.347] },
  draft:  { E: [.679, -.407] },
  brew:   { S: [-.088, .236] },
};
export const landmarkMeta = {
  bricks: { label: 'Brick stack', line: 'Snap! Aligned on studs.' },
  rover:  { label: 'Rover bay', line: 'All four wheels squared up.' },
  plane:  { label: 'Hangar pad', line: 'Cleared for stud runway.' },
  arch:   { label: 'Workshop arch', line: 'Welcome to Bricks Plaza.' },
  rack:   { label: 'Parts rack', line: 'Sorted by color & height.' },
  cart:   { label: 'Tool cart', line: 'Fresh bricks on deck.' },
  kiosk:  { label: 'Coffee kiosk', line: 'Espresso & spare tiles.' },
  lamp:   { label: 'Street lamp', line: 'Keeping the aisle lit.' },
  wall:   { label: 'Planter wall', line: 'Bay divider, stud-locked.' },
  crates: { label: 'Shipping crates', line: 'Ready for dispatch.' },
};
// The little rooms in the wall, and the seconds each takes over its eight frames.
export const wallRoomTimes = {
  canteen: 1.1, servers: 1.6, stage: .96, bunk: 3.2, greenhouse: 1.9, gym: 2.1,
  library: 2.9, bath: 1.7, laundry: 1.8, cinema: 2.4, aquarium: 2.6, studio: 2.2,
};
