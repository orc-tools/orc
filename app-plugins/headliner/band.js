// The stage and the two send-offs share a sheet of paper cutouts. Coordinates
// are in the original drawings, before the sheet was printed at 75%. Each
// hand turns about its wrist and rides the swing of the arm it's pinned to.
export const band = {
  gary: {
    width: 1256, height: 1256,
    parts: [
      { name: 'left-arm', cell: [4, 1396, 376, 368], at: [76, 268], pin: [371, 510],
        hand: { name: 'left-stick', cell: [732, 1396, 300, 384], at: [52, 16], pin: [168, 340] } },
      { name: 'right-arm', cell: [388, 1396, 336, 380], at: [796, 240], pin: [874, 510],
        hand: { name: 'right-stick', cell: [1040, 1396, 288, 372], at: [908, 0], pin: [1060, 307] } },
      { name: 'drums', cell: [4, 4, 1256, 868], at: [0, 388] },
      { name: 'kick', cell: [1336, 1216, 564, 508], at: [324, 748], pin: [606, 1011] },
      { name: 'mohawk', cell: [4, 880, 612, 508], at: [276, 0], pin: [626, 436] },
    ],
  },
  sheila: {
    width: 1192, height: 1320,
    parts: [
      { name: 'plait', cell: [1920, 1556, 328, 200], at: [864, 256], pin: [911, 353] },
      { name: 'braid', cell: [4, 1788, 372, 304], at: [800, 400], pin: [853, 454] },
      { name: 'guitar', cell: [1264, 4, 1140, 1204], at: [0, 116] },
      { name: 'fringe', cell: [624, 880, 632, 504], at: [348, 0], pin: [681, 424] },
      { name: 'pick', cell: [1920, 1216, 464, 332], at: [636, 736], pin: [1017, 836] },
    ],
  },
};
