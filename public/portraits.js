// Local artwork. Keep the order stable for people who have saved a guide.
export const names = ["Alba","Inés","Luz","Vera","Leo","Nico","Simón","Teo"];
// Skin, hair, jacket, backdrop, iris.
const palette = [
  ["#ffc79e","#502637","#00675f","#9adaca","#366953"],
  ["#b96d49","#302034","#6f3859","#ffc6a7","#7b4425"],
  ["#f4ac83","#a03b23","#283f72","#a6d8ea","#357487"],
  ["#914c32","#251b2b","#006962","#ffd17d","#713926"],
  ["#e9a275","#342436","#213954","#9cbddf","#755535"],
  ["#ae5d3f","#251c27","#674268","#cfbcea","#664432"],
  ["#ffd1af","#744632","#124d53","#a8dfcd","#3e6874"],
  ["#85442e","#26212c","#364366","#f5bf9a","#6e3a25"]
];

const styles = [
  "M19 49C6 15 36 3 54 10Q85 8 76 52L70 38Q57 36 44 23Q40 31 26 37L22 55Z",
  "M18 48C3 37 14 24 21 23Q18 8 36 10Q46 0 59 10Q77 6 76 24Q91 31 77 51L70 37Q66 37 65 29Q55 35 47 29Q32 36 28 30L23 48Z",
  "M16 55Q9 16 37 10Q79 -1 81 48L75 59Q73 34 63 24Q52 37 26 38L19 60Z",
  "M18 46Q11 15 43 12Q81 8 78 46Q58 42 46 24Q39 37 18 46Z",
  "M20 49L15 34Q13 24 22 19L18 10Q27 14 49 7Q72 0 71 17Q87 20 75 49L67 27Q44 34 29 29Z",
  "M20 50Q7 18 26 19Q30 3 46 10Q63 0 68 15Q82 15 77 34L74 48L67 30L30 29Z",
  "M20 47Q8 24 27 17Q39 0 67 12L77 9Q79 17 74 21Q83 29 75 48L66 27Q48 37 29 30Z",
  "M19 47Q9 9 48 10Q87 9 76 47L68 31Q48 27 27 31Z"
];

let serial = 0;
export function portrait(index) {
  const [skin,hair,suit,bg,iris] = palette[index];
  // The same guide may appear in the dock, panel and selector simultaneously.
  const id = "guide-art-"+(++serial);
  const curly = index===1 || index===5;
  const gradient = (key, color, shadow, sheen) =>
    `<radialGradient id="${id}-${key}" cx=".34" cy=".3" r=".76">
      <stop stop-color="${sheen}"/><stop offset=".56" stop-color="${color}"/>
      <stop offset="1" stop-color="${shadow}"/>
    </radialGradient>`;
  const eye = x => `<g transform="translate(${x} 48)">
    <path fill="none" stroke="${hair}" stroke-linecap="round" stroke-width="${index<4?2.5:3.4}" d="M-6 -9 Q0 ${index%2?-14:-12} 6 -10"/>
    <g class="guide-eye">
      <ellipse rx="6.5" ry="6" fill="#fff8ef"/>
      <ellipse rx="4.9" ry="5.9" fill="${iris}"/>
      <ellipse cy="-1" rx="3.9" ry="4.6" fill="#201d2b"/>
      <circle cx="-1.6" cy="-3" r="1.8" fill="white"/>
      <circle cx="2" cy="1.6" r=".85" fill="white"/>
      <path d="M-6 -2Q0 -10 6 -2" stroke="${hair}" stroke-width="1.7" stroke-linecap="round" fill="none"/>
    </g>
  </g>`;
  const curls = Array.from({length:10},(_,i)=>
    `<circle cx="${48+26*Math.cos(i*Math.PI/9)}" cy="${28-12*Math.sin(i*Math.PI/9)}" r="${7+i%3}" fill="url(#${id}-hair)"/>`).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" aria-hidden="true" focusable="false">
    <defs>
      ${gradient("hair",hair,"#130f20","#76515a")}
      <linearGradient id="${id}-locks" x1="0" y1="0" x2=".65" y2="1">
        <stop stop-color="${hair}"/><stop offset=".55" stop-color="${hair}"/>
        <stop offset="1" stop-color="#170e20"/>
      </linearGradient>
      ${gradient("skin",skin,"#863229",["#ffdfbc","#d48b61","#ffd2ac","#bf7756","#ffd0a1","#d88158","#ffe7cd","#ad624a"][index])}
      ${gradient("sky",bg,bg,"#fffdf6")}
    </defs>
    <circle cx="48" cy="48" r="48" fill="url(#${id}-sky)"/>
    ${index<3?`<path fill="${hair}" d="M11 69Q14 55 15 37C17 1 79 -5 81 43L85 72Q79 83 48 80Q18 84 11 69Z"/>`:""}
    ${index===3?`<ellipse cx="48" cy="14" rx="17" ry="13" fill="${hair}"/><path d="M36 14Q46 10 60 14" stroke="#edb25e" stroke-width="3"/>`:""}
    <path fill="${suit}" d="M8 98Q11 75 43 73H53Q85 75 88 98Z"/>
    <path fill="#fff" opacity=".14" d="M9 97Q14 80 34 76L19 97ZM87 97Q82 80 62 76L77 97Z"/>
    <path fill="#f5fcff" d="M33 74L48 100L63 74L48 80Z"/>
    <path fill="${skin}" d="M39 67V75L48 82L57 75V67Z"/>
    <path fill="#e8a448" d="${index<4?"M43 80Q48 85 53 80L49 85L51 91L47 94L46 85Z":"M42 82L48 80L54 82L51 87L53 97H43L45 87Z"}"/>
    <path fill="#fff" opacity=".22" d="M33 74L23 83L30 84L27 88L44 97ZM63 74L73 83L66 84L69 88L52 97Z"/>
    <circle cx="64" cy="84" r="1.75" fill="#ffdb87"/>
    <g class="guide-face">
      <g fill="${skin}"><circle cx="20" cy="50" r="7"/><circle cx="76" cy="50" r="7"/></g>
      <path fill="url(#${id}-skin)" d="M20 43Q20 14 48 14Q76 14 76 43L74 57C72 69 56 76 48 76S24 69 22 57Z"/>
      <path fill="url(#${id}-locks)" d="${styles[index]}"/>
      ${curly?curls:`<path fill="#fff" opacity=".16" d="M24 27Q32 11 63 15Q37 18 24 27ZM29 28Q43 18 55 20Q42 21 29 28Z"/>`}
      ${index<4?'<g fill="#ffdb87"><circle cx="19" cy="57" r="2.4"/><circle cx="77" cy="57" r="2.4"/></g>':""}
      ${[5,7].includes(index)?`<path fill="${hair}" opacity=".85" d="M21 50Q32 69 39 60Q48 56 57 60Q65 69 75 50C74 68 58 78 48 78S22 68 21 50"/>`:""}
      <g fill="#e05245" opacity=".32"><ellipse cx="30" cy="56" rx="5" ry="3"/><ellipse cx="66" cy="56" rx="5" ry="3"/></g>
      ${eye(36)}${eye(60)}
      <path d="M45 55Q48 58 51 55" fill="none" stroke="#773521" stroke-width="1.7" opacity=".6"/>
      ${[1,3,4,6].includes(index)?'<g stroke="#312939" stroke-width="2.3" fill="none"><circle cx="36" cy="48" r="10"/><circle cx="60" cy="48" r="10"/><path d="M46 47Q48 45 50 47M26 46L21 44M70 46L75 44"/></g>':""}
      ${[0,2,6].includes(index)?'<path d="M29 54h.5M33 56h.5M37 55h.5M59 55h.5M63 56h.5M67 54h.5" stroke="#984f32" stroke-linecap="round" stroke-width="1.35" opacity=".65"/>':""}
      <path fill="#651f32" d="M38 60Q48 63 58 60Q48 77 38 60"/>
      <path fill="#fffdfa" d="M39 60Q48 63 57 60Q53 67 41 63Z"/>
      <path fill="#fd928a" d="M43 67Q48 64 53 67Q48 71 43 67"/>
    </g>
  </svg>`;
  return document.importNode(new DOMParser().parseFromString(svg,"image/svg+xml").documentElement,true);
}
