/* 앱 상태와 정적 목록 (도구, 색상) */
(function (P) {
  "use strict";

  P.COLORS = [
    { name: "잉크 블랙", hex: "#1A1A1A" },
    { name: "페이퍼 화이트", hex: "#FFFDF5" },
    { name: "다람쥐 브라운", hex: "#A9683A" },
    { name: "도토리 크림", hex: "#E8C39E" },
    { name: "나뭇잎 그린", hex: "#5F7F45" },
    { name: "하늘 블루", hex: "#6F9FBF" },
    { name: "체리 레드", hex: "#C0503C" },
    { name: "머스터드 옐로", hex: "#D9A62E" },
    { name: "라벤더", hex: "#8E7C9B" },
    { name: "스톤 그레이", hex: "#8A8A8A" },
  ];

  P.ICONS = {
    select:
      '<rect x="3" y="3" width="14" height="14" stroke-dasharray="3 2"/>',
    lasso:
      '<ellipse cx="9" cy="9" rx="6" ry="5" stroke-dasharray="3 2"/><path d="M7.5 14.5L5 19"/>',
    hand:
      '<path d="M6.5 10V6.5a1.3 1.3 0 012.6 0V9V5.5a1.3 1.3 0 012.6 0V9V6.5a1.3 1.3 0 012.6 0V13a5 5 0 01-5 5h-.9a4 4 0 01-3.1-1.5L4.1 13.8a1.35 1.35 0 012-1.8l.4.3"/>',
    pencil:
      '<path d="M4 16l1-4L14 3l3 3-9 9-4 1z"/><path d="M12 5l3 3"/>',
    brush:
      '<path d="M14.5 3.5l2 2L9 13l-2-2z"/><path d="M7 11c-2.2 0-3.5 2-3.5 4.5C6 15.5 8 14.2 8 12"/>',
    eraser:
      '<path d="M4.5 12.5L12 5l5 5-7.5 7.5H6z"/><path d="M9 8.5l5 5"/>',
    bucket:
      '<path d="M4 9l5.5-5.5L15 9l-5.5 5.5z"/><path d="M4 9h11"/><path d="M16.6 12.2l1.3 2.2a1.55 1.55 0 11-2.7 0l1.4-2.2z"/>',
    eyedropper:
      '<path d="M13 3l4 4-1.8 1.8-4-4z"/><path d="M12 6.8L4 15v3h3l8.2-8.2"/>',
    line:
      '<path d="M4.5 15.5L15.5 4.5"/><rect x="2.5" y="14" width="3" height="3" fill="currentColor" stroke="none"/><rect x="14.5" y="2.5" width="3" height="3" fill="currentColor" stroke="none"/>',
    rect: '<rect x="3.5" y="4.5" width="13" height="11"/>',
    ellipse: '<ellipse cx="10" cy="10" rx="6.5" ry="5.5"/>',
    text: '<path d="M4 4h12M10 4v12M7 16h6"/>',
    stamp: '<span class="tool-emoji" aria-hidden="true">🐿</span>',
    zoom:
      '<circle cx="9" cy="9" r="5.5"/><path d="M13 13l4 4M6.6 9h4.8M9 6.6v4.8"/>',
  };

  P.TOOLS = [
    { id: "select", name: "선택", key: "V" },
    { id: "lasso", name: "올가미", key: "M" },
    { id: "hand", name: "손", key: "H" },
    { id: "pencil", name: "연필", key: "P" },
    { id: "brush", name: "브러시", key: "B" },
    { id: "eraser", name: "지우개", key: "E" },
    { id: "bucket", name: "채우기", key: "G" },
    { id: "eyedropper", name: "스포이드", key: "I" },
    { id: "line", name: "선", key: "N" },
    { id: "rect", name: "사각형", key: "R" },
    { id: "ellipse", name: "타원", key: "O" },
    { id: "text", name: "텍스트", key: "T" },
    { id: "stamp", name: "도장", key: "S" },
    { id: "zoom", name: "줌", key: "Z" },
  ];

  P.TOOL_MAP = {};
  P.SHORTCUTS = {};
  P.TOOLS.forEach(function (tool) {
    P.TOOL_MAP[tool.id] = tool;
    P.SHORTCUTS[tool.key.toLowerCase()] = tool.id;
  });

  P.state = {
    doc: { width: 512, height: 342, name: "제목 없음.pico" },
    tool: "pencil",
    ink: "#1A1A1A",
    paper: "#FFFDF5",
    brushSize: 2,
    textSize: 12,
    pattern: "solid",
    shapeFill: false,
    stamp: { id: "squirrel-face", scale: 1, flipX: false },
    zoom: 1,
    showGrid: true,
    showPreview: true,
    selection: null,
    pointer: { x: 0, y: 0, inside: false },
    ready: false,
  };

  P.toolName = function (id) {
    return (P.TOOL_MAP[id] && P.TOOL_MAP[id].name) || id;
  };
})(window.Pico = window.Pico || {});
