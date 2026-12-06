import { pen, brush, eraser } from "./freehand.js";
import { line, rect, ellipse, roundRect } from "./shapes.js";
import { bucket } from "./bucket.js";
import { selection } from "./selection.js";
import { hand } from "./hand.js";

export const tools = {
  select: selection,
  hand,
  bucket,
  pen,
  brush,
  eraser,
  line,
  rect,
  ellipse,
  roundRect,
};
