// All drawing parameters are local constants. No user data enters the SVG.
export const names = ["Alba","Inés","Luz","Vera","Leo","Nico","Simón","Teo"];
const styles = [
  ["#f8d6b4","#522f2b","#215253","#d9efe7"],
  ["#ae6645","#2c2029","#744264","#f8e3dc"],
  ["#eab28a","#973f25","#304575","#dceafa"],
  ["#85503b","#211c27","#006761","#fae6bd"],
  ["#e8ac7b","#382936","#283759","#d8e8f2"],
  ["#a96443","#281f29","#644362","#e6deef"],
  ["#ffd8b8","#795039","#114d52","#d9eee2"],
  ["#85513c","#29212a","#314360","#f8e1cd"]
];
export function portrait(index) {
  const [skin,hair,suit,bg] = styles[index];
  const curls = Array.from({length:9},(_,i)=>
    `<circle cx="${48+28*Math.cos(i*Math.PI/8)}" cy="${40-22*Math.sin(i*Math.PI/8)}" r="10"/>`).join("");
  const cap = [
    '<path d="M18 47Q10 5 53 9Q84 9 79 41Q62 40 42 23Q36 36 18 47"/>',
    curls,
    '<path d="M16 45Q13 8 46 10Q83 5 80 49L68 28Q49 42 16 45"/>',
    '<circle cx="49" cy="13" r="13"/><path d="M17 44Q17 7 48 11Q80 8 79 44Q57 39 48 24Q38 39 17 44"/>',
    '<path d="M18 44Q10 32 20 17L16 11Q36 17 52 9Q85 1 78 45L68 28Q40 38 28 28Z"/>',
    curls,
    '<path d="M18 45Q9 17 29 17Q67 -5 80 24L73 44L63 24Q41 38 27 32Z"/>',
    '<path d="M18 42Q14 9 48 9Q82 9 78 42L69 28Q46 32 27 28Z"/>'
  ][index];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">
    <rect width="96" height="96" rx="48" fill="${bg}"/>
    ${index<3?'<rect x="15" y="12" width="66" height="69" rx="27" fill="'+hair+'"/>':""}
    <path fill="${suit}" d="M10 96Q12 70 48 70Q84 70 86 96"/>
    <path fill="#fff" d="M34 71L48 95L62 71"/>
    <path fill="#e8a44e" d="M43 77H53L50 82L53 89L48 96L43 89L46 82Z"/>
    <g fill="${skin}"><circle cx="20" cy="49" r="7"/><circle cx="76" cy="49" r="7"/>
    <rect x="19" y="14" width="58" height="61" rx="28"/></g>
    <g fill="${hair}">${cap}</g>
    <g fill="#241c27"><ellipse cx="35" cy="48" rx="3.3" ry="4.6"/><ellipse cx="61" cy="48" rx="3.3" ry="4.6"/></g>
    <g fill="white"><circle cx="36" cy="46" r="1.3"/><circle cx="62" cy="46" r="1.3"/></g>
    <g fill="none" stroke="#35212b" stroke-linecap="round" stroke-width="2.5">
    <path d="M30 40q4 -3 9 -1M57 39q5 -2 9 1"/>
    ${[1,3,4,6].includes(index)?'<circle cx="35" cy="48" r="10"/><circle cx="61" cy="48" r="10"/><path d="M45 48h6"/>':""}
    </g>
    <path fill="#6b2536" d="M39 59Q48 62 57 59Q48 75 39 59"/>
    <path stroke="white" stroke-width="2" fill="none" d="M42 61Q48 63 54 61"/>
    <path fill="#fff" opacity=".25" d="M29 75L25 83L42 96ZM67 75L71 83L54 96Z"/>
  </svg>`;
  const icon = new DOMParser().parseFromString(svg,"image/svg+xml").documentElement;
  icon.setAttribute("aria-hidden","true");
  return document.importNode(icon,true);
}
