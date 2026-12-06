/* 도구 등록소 */
(function (P) {
  "use strict";

  P.TOOL_IMPL = {};

  P.registerTool = function (id, impl) {
    impl.id = id;
    P.TOOL_IMPL[id] = impl;
  };
})(window.Pico = window.Pico || {});
