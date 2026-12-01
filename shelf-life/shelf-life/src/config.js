// game settings + content. most balancing lives in here

export const GAME_NAME = 'Shelf Life';
export const NET_VERSION = 4;
export const PEER_PREFIX = 'shelflife-rm-';
export const MAX_PLAYERS = 4;

export const START_MONEY = 100;
export const DAY_START = 8 * 60;
export const DAY_END = 20 * 60;
export const MINUTES_PER_SEC = 2; // 12h day = 6 real minutes
export const MAX_CUSTOMERS = 7;
export const MAX_ENTS = 140;

// total xp needed for each level (index 0 = level 1)
export const LEVELS = [0, 80, 220, 450, 800, 1300, 2000, 3000, 4500, 6500];

export const SHELF_COSTS = [0, 0, 150, 250, 400, 600, 850, 1150, 1500, 2000];
export const AD_COST = 60;
export const CASHIER_WAGE = 45;
export const CASHIER_LEVEL = 3;

export const BOX_SIZES = {
  s: [0.30, 0.18, 0.24],
  m: [0.38, 0.26, 0.30],
  l: [0.46, 0.32, 0.38],
};

// cost = what you pay per unit, price = normal store price
// dim = w/h/d in meters, fit = [across, deep, stacked] per shelf section
export const PRODUCTS = [
  { id: 'cola', name: 'Fizz Cola', short: 'COLA', cost: 0.80, price: 1.99, box: 12, lvl: 1, shape: 'can', color: 0xd8312f, color2: 0xffffff, dim: [0.066, 0.122, 0.066], fit: [6, 3, 1], boxSize: 's' },
  { id: 'chips', name: 'Crunch Chips', short: 'CHIPS', cost: 1.00, price: 2.49, box: 10, lvl: 1, shape: 'bag', color: 0xf2c12e, color2: 0xd8312f, dim: [0.15, 0.21, 0.07], fit: [4, 4, 1], boxSize: 'm' },
  { id: 'candy', name: 'Choco Bar', short: 'CHOCO', cost: 0.55, price: 1.49, box: 16, lvl: 1, shape: 'bar', color: 0x7a3fa0, color2: 0xf2c12e, dim: [0.13, 0.022, 0.045], fit: [5, 4, 2], boxSize: 's' },
  { id: 'water', name: 'Spring Water', short: 'WATER', cost: 0.45, price: 1.29, box: 12, lvl: 1, shape: 'bottle', color: 0x9fd8f5, color2: 0x1f6fb5, dim: [0.066, 0.198, 0.066], fit: [6, 3, 1], boxSize: 's' },
  { id: 'cereal', name: 'Oat Rings', short: 'OATS', cost: 2.40, price: 4.99, box: 8, lvl: 2, shape: 'cereal', color: 0xf08a24, color2: 0xfff1c9, dim: [0.18, 0.27, 0.065], fit: [4, 4, 1], boxSize: 'l' },
  { id: 'bread', name: 'White Bread', short: 'BREAD', cost: 1.50, price: 3.29, box: 8, lvl: 2, shape: 'loaf', color: 0xe0b27a, color2: 0xc0392b, dim: [0.11, 0.115, 0.17], fit: [6, 2, 1], boxSize: 'm' },
  { id: 'milk', name: 'Milk', short: 'MILK', cost: 1.30, price: 2.89, box: 8, lvl: 2, shape: 'carton', color: 0xf4f4f4, color2: 0x2e86de, dim: [0.075, 0.21, 0.075], fit: [6, 3, 1], boxSize: 'm' },
  { id: 'cookies', name: 'Cookies', short: 'COOKIE', cost: 1.70, price: 3.69, box: 10, lvl: 3, shape: 'tube', color: 0x2e86de, color2: 0x8b5a2b, dim: [0.2, 0.07, 0.07], fit: [3, 4, 2], boxSize: 'm' },
  { id: 'juice', name: 'Orange Juice', short: 'JUICE', cost: 1.60, price: 3.49, box: 8, lvl: 3, shape: 'jug', color: 0xff9f1a, color2: 0x2e8b57, dim: [0.09, 0.25, 0.09], fit: [6, 3, 1], boxSize: 'm' },
  { id: 'tp', name: 'Toilet Paper', short: 'TP', cost: 3.00, price: 6.49, box: 6, lvl: 3, shape: 'rolls', color: 0xfafafa, color2: 0x7fb3e6, dim: [0.196, 0.105, 0.196], fit: [4, 1, 2], boxSize: 'l' },
  { id: 'coffee', name: 'Coffee Beans', short: 'COFFEE', cost: 3.80, price: 7.99, box: 6, lvl: 4, shape: 'pouch', color: 0x5b3a29, color2: 0xd4a017, dim: [0.11, 0.19, 0.07], fit: [6, 3, 1], boxSize: 'm' },
  { id: 'soap', name: 'Dish Soap', short: 'SOAP', cost: 1.90, price: 4.29, box: 8, lvl: 4, shape: 'soap', color: 0x3bb54a, color2: 0xffffff, dim: [0.07, 0.185, 0.045], fit: [6, 3, 1], boxSize: 's' },
  { id: 'batt', name: 'Batteries', short: 'BATT', cost: 2.80, price: 6.99, box: 8, lvl: 5, shape: 'battery', color: 0x222222, color2: 0xf2c12e, dim: [0.09, 0.14, 0.025], fit: [6, 3, 1], boxSize: 's' },
  { id: 'robot', name: 'Toy Robot', short: 'ROBOT', cost: 7.00, price: 14.99, box: 4, lvl: 5, shape: 'robot', color: 0x9aa7b5, color2: 0xe74c3c, dim: [0.1, 0.19, 0.08], fit: [5, 2, 1], boxSize: 'm' },
  { id: 'phones', name: 'Headphones', short: 'PHONES', cost: 11.00, price: 24.99, box: 4, lvl: 6, shape: 'phones', color: 0x1e1e24, color2: 0x19d3c5, dim: [0.16, 0.18, 0.07], fit: [4, 3, 1], boxSize: 'm' },
];

export const capacity = (p) => {
  const f = PRODUCTS[p].fit;
  return f[0] * f[1] * f[2];
};

export const boxCost = (p) => Math.round(PRODUCTS[p].cost * PRODUCTS[p].box * 100) / 100;

export const PLAYER_COLORS = [0x3fa7ff, 0xff8a3d, 0x52cc6a, 0xc77dff];
