// Run mode: every floor is built from random rooms, stitched together left to right.
//
// Every room is 12 rows tall. Row 10 is the floor you walk in and out on (you stand on row 9).
// Only the inside of a room is written here; the game adds a doorway column on each side
// (wall above, a 2-tall gap on rows 8-9, floor below), so any two rooms fit together.
//
// Same tiles as levels.js. movers use the room's own columns and rows.
// diff: 1 = easy, 2 = medium, 3 = hard. Deeper floors use harder rooms, and more of them.

const ROOMS = [
  {
    name: "spike pit", diff: 1,
    map: [
      "##########",
      "..........",
      "..........",
      "..........",
      "..........",
      "..........",
      "..........",
      "..........",
      "..........",
      "..........",
      "###^^^^###",
      "##########",
    ],
  },
  {
    name: "plank hop", diff: 1,
    map: [
      "##############",
      "..............",
      "..............",
      "..............",
      "..............",
      "..............",
      "..............",
      "....======....",
      "..............",
      "..............",
      "##^^^^^^^^^^##",
      "##############",
    ],
  },
  {
    name: "ceiling crawl", diff: 2,
    map: [
      "##############",
      "##############",
      "##############",
      "##############",
      "##############",
      "##############",
      "..............",
      "..............",
      "..............",
      "..............",
      "##^^^^^^^^^^##",
      "##############",
    ],
  },
  {
    name: "ball tunnel", diff: 2,
    map: [
      "############",
      "############",
      "############",
      "############",
      "############",
      "############",
      "############",
      "............",
      "............",
      "............",
      "############",
      "############",
    ],
    movers: [[6, 7, 6, 9, 2.2]],
  },
  {
    name: "the wall", diff: 2,
    map: [
      "############",
      "............",
      "............",
      ".....###....",
      ".....###....",
      ".....###....",
      ".....###....",
      ".....###....",
      ".....###....",
      ".....###....",
      "###^^###^^##",
      "############",
    ],
  },
  {
    name: "snot swing", diff: 2,
    map: [
      "###################",
      "...................",
      "...................",
      "...................",
      "...................",
      ".......*...........",
      "...................",
      "...................",
      "...................",
      "...................",
      "###^^^^^^^^^^^#####",
      "###################",
    ],
  },
  {
    name: "ball over the plank", diff: 3,
    map: [
      "##############",
      "..............",
      "..............",
      "..............",
      "..............",
      "..............",
      "..............",
      "....======....",
      "..............",
      "..............",
      "##^^^^^^^^^^##",
      "##############",
    ],
    movers: [[4, 5, 9, 5, 2.6]],
  },
  {
    name: "double lick", diff: 3,
    map: [
      "##########################",
      "..........................",
      "..........................",
      "..........................",
      "..........................",
      ".......*.......*..........",
      "..........................",
      "..........................",
      "..........................",
      "..........................",
      "###^^^^^^^^^^^^^^^########",
      "##########################",
    ],
  },
];

const START_ROOM = {
  map: [
    "####",
    "....",
    "....",
    "....",
    "....",
    "....",
    "....",
    "....",
    "....",
    ".S..",
    "####",
    "####",
  ],
};
const END_ROOM = {
  map: [
    "#####",
    ".....",
    ".....",
    ".....",
    ".....",
    ".....",
    ".....",
    ".....",
    ".....",
    "...E.",
    "#####",
    "#####",
  ],
};

// a doorway column: wall, then a 2-tall gap you walk through, then floor
const DOOR = ["#", "#", "#", "#", "#", "#", "#", "#", ".", ".", "#", "#"];
const WALL = ["#", "#", "#", "#", "#", "#", "#", "#", "#", "#", "#", "#"];

// build a random floor for this depth (1 = the first floor)
function buildFloor(depth, onlyRooms) {
  const maxDiff = depth <= 1 ? 1 : depth <= 3 ? 2 : 3;
  const count = Math.min(2 + Math.floor(depth / 2), 6);
  const pool = ROOMS.filter((r) => r.diff <= maxDiff);
  const picked = [];
  if (onlyRooms) picked.push(...onlyRooms); // for testing one room at a time
  else {
    while (picked.length < count) {
      const r = pool[Math.floor(Math.random() * pool.length)];
      if (picked[picked.length - 1] !== r) picked.push(r); // never the same room twice in a row
    }
  }
  const rooms = [START_ROOM, ...picked, END_ROOM];
  const rows = Array.from({ length: 12 }, () => "");
  const movers = [];
  const speedUp = Math.min(1.6, 1 + 0.06 * (depth - 1)); // spiky balls get a bit faster deeper down
  rooms.forEach((room, n) => {
    const left = n === 0 ? WALL : DOOR, right = n === rooms.length - 1 ? WALL : DOOR;
    const offset = rows[0].length + 1; // where this room's inside starts
    for (let r = 0; r < 12; r++) rows[r] += left[r] + room.map[r] + right[r];
    for (const [c0, r0, c1, r1, period, phase = 0] of room.movers || []) {
      movers.push([c0 + offset, r0, c1 + offset, r1, period / speedUp, phase]);
    }
  });
  return {
    name: `Sewer depth ${depth}`,
    hint: depth === 1 ? "RUN MODE: every floor is random and you only have 3 lives. How deep can you go?" : "",
    map: rows,
    movers,
    bg: depth,
  };
}
