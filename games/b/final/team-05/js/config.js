// 게임 밸런스 수치를 한 곳에서 관리한다.
const CONFIG = {
  W: 960,
  H: 540,
  GROUND_Y: 462,

  // 물리
  GRAVITY: 1500,
  THROW_ANGLE: (42 * Math.PI) / 180,
  THROW_MIN: 520,
  THROW_MAX: 1160,
  CHARGE_TIME: 0.95, // 완충까지 걸리는 시간(초)

  // 이동
  MOVE_SPEED: 270,
  SIB_MIN_X: 95,
  SIB_MAX_X: 430,
  TIGER_MIN_X: 585,
  TIGER_MAX_X: 840,
  BELLY_R: 60,

  // 잡힘 / 덮치기
  CATCH_DIST: 112,       // 호랑이와 이 거리 안으로 들어오면 즉시 잡힘
  GRACE_SEC: 1.2,        // 탈출 직후 무적 시간
  LUNGE_WINDUP: 0.7,
  LUNGE_SPEED: 900,
  LUNGE_REST: 0.9,
  RETURN_SPEED: 340,
  LUNGE_MIN: 6,
  LUNGE_MAX: 9,
  CLIMAX_TIGER_SPEED: 85, // 클라이맥스 속도(기존보다는 느리지만 방심하면 어렵다)

  // 목표/규칙
  CANDY_GOAL: 18,
  CANDY_LIFE: 5.5,
  MAX_COUNT: 10,
  IMPATIENCE_SEC: 7, // 가만히 있어도 7초마다 카운트 +1
  HIT_PLAN: [5, 6, 7, 8, 9, 10], // 터뜨릴 때마다 필요한 명중 수

  // 진행
  INTRO_SEC: 25,
  TUTORIAL_SEC: 20,
  ESCAPE_SEC: 9,
  ESCAPE_PRESSES: 12,

  // 손동작 탈출
  HAND_TRAVEL: 1.4,  // 손이 움직인 누적 거리(화면 폭 기준)로 판정
  CLASP_SEC: 1.5,    // 두 손을 모으거나 높이 들고 버티는 시간
  MOTION_MIN: 0.015, // 프레임 차분 임계값(화면의 1.5% 이상 변하면 움직임)
  MOTION_FILL: 0.7,  // 움직이는 동안 초당 게이지 충전량(약 1.4초면 충전)

  // 2라운드: 호랑이와 줄다리기
  TUG_INTRO: 1.7,       // 설명 시간
  TUG_TIME: 13,         // 제한 시간(초)
  TUG_START: 0.5,       // 시작 위치
  TUG_PRESS: 0.015,     // SPACE/ENTER 1회당 당기는 힘
  TUG_DRAIN: 0.07,      // 호랑이 기본 당김(초당)
  TUG_SURGE_DRAIN: 0.22,// 호랑이 강한 당김(초당)
  TUG_SURGE_WARN: 0.7,  // 강한 당김 예고
  TUG_SURGE_LEN: 1.2,   // 강한 당김 지속
  TUG_SURGE_EVERY: 4.5  // 강한 당김 주기
};
