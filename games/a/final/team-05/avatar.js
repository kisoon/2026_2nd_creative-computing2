/* 사람 형태 캐릭터를 랜덤으로 생성한다. (외부 의존성 없음) */
(function () {
  'use strict';

  const SKINS = ['#f9d7bd', '#efc09b', '#d9a066', '#c08552', '#9c6b43', '#7a4f2d'];
  const HAIRS = ['#161616', '#2b1b12', '#4a2c17', '#6f4e2e', '#a1642c', '#c9a227', '#6b7280', '#7c3aed'];
  const SHIRTS = ['#2563eb', '#dc2626', '#059669', '#d97706', '#7c3aed', '#0891b2', '#db2777', '#475569'];
  const BGS = ['#dbeafe', '#fee2e2', '#dcfce7', '#fef3c7', '#ede9fe', '#cffafe', '#fce7f3'];

  const rand = (arr) => arr[Math.floor(Math.random() * arr.length)];

  window.makeAvatar = function makeAvatar() {
    const skin = rand(SKINS);
    const hair = rand(HAIRS);
    const shirt = rand(SHIRTS);
    const bg = rand(BGS);
    const style = Math.floor(Math.random() * 3);
    const glasses = Math.random() < 0.25;

    let hairSvg = '';
    if (style === 0) {
      hairSvg = `<path d="M30 42 Q30 18 50 18 Q70 18 70 42 Q64 30 50 30 Q36 30 30 42 Z" fill="${hair}"/>`;
    } else if (style === 1) {
      hairSvg = `<path d="M28 40 Q28 16 50 16 Q72 16 72 40 L74 66 Q68 50 66 40 Q58 28 50 28 Q42 28 34 40 Q32 50 26 66 Z" fill="${hair}"/>`;
    } else {
      hairSvg = `<path d="M30 42 Q30 18 50 18 Q70 18 70 42 Q64 30 50 30 Q36 30 30 42 Z" fill="${hair}"/>
                 <circle cx="50" cy="15" r="8" fill="${hair}"/>`;
    }

    const glassesSvg = glasses
      ? `<g fill="none" stroke="#222" stroke-width="1.6">
           <circle cx="42" cy="45" r="5"/><circle cx="58" cy="45" r="5"/><path d="M47 45h6"/>
         </g>`
      : '';

    return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle cx="50" cy="50" r="49" fill="${bg}" stroke="rgba(0,0,0,.12)" stroke-width="2"/>
      <path d="M18 100 Q18 63 50 63 Q82 63 82 100 Z" fill="${shirt}"/>
      <rect x="43" y="55" width="14" height="12" rx="5" fill="${skin}"/>
      <circle cx="50" cy="44" r="20" fill="${skin}"/>
      ${hairSvg}
      <circle cx="42" cy="45" r="2.6" fill="#1f2937"/>
      <circle cx="58" cy="45" r="2.6" fill="#1f2937"/>
      ${glassesSvg}
      <path d="M44 53 Q50 58 56 53" fill="none" stroke="#9f1239" stroke-width="2" stroke-linecap="round"/>
    </svg>`;
  };
})();
