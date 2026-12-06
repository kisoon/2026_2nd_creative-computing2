import { initCanvas } from "./canvas.js";
import { initInput } from "./input.js";
import { initUI } from "./ui.js";
import "./history.js";
import { state } from "./state.js";
import { updateCursor } from "./canvas.js";

initUI();
initInput();
initCanvas();
updateCursor(state.tool);
