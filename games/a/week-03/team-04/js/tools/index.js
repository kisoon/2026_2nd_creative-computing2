// picopaint — tool registry

import pen from './pen.js';
import eraser from './eraser.js';
import bucket from './bucket.js';
import select from './select.js';
import hand from './hand.js';
import { createShapeTool } from './shapes.js';

const registry = {
  select,
  hand,
  bucket,
  pen,
  eraser,
  line: createShapeTool('line'),
  rect: createShapeTool('rect'),
  oval: createShapeTool('oval'),
};

export function getTool(id) {
  return registry[id] || pen;
}
