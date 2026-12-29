/* The drawing of the RAM stick. Its label shows the profile, and its small ID chip shows the state. */
const Stick = (() => {
  const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
  const chip = (x, w = 58, h = 66) => `<rect class="chip" x="${x}" y="34" width="${w}" height="${h}" rx="3"/><rect class="chip-top" x="${x + 3.5}" y="37.5" width="${w - 7}" height="${h - 7}" rx="2"/>`;
  let pins = '';
  for (let x = 22; x < 700; x += 7.2) if (Math.abs(x + 2.4 - 372) > 8) pins += `<rect class="pin" x="${x.toFixed(1)}" y="137" width="4.8" height="14" rx="1"/>`;
  const board = 'M14 12H706a6 6 0 0 1 6 6V62a7 7 0 0 0 0 14V151H378a5 5 0 0 0-10 0H8V76a7 7 0 0 0 0-14V18a6 6 0 0 1 6-6Z';
  const traces = [0, 1, 2, 3, 4, 5].map(i => `<path class="trace" d="M${308 - i * 4} ${112 + i * 3}H${40 + i * 30}"/><path class="trace" d="M${388 + i * 4} ${112 + i * 3}H${680 - i * 30}"/>`).join('');
  /** name, line, small: the three lines of the label. state: '', 'hurt' or 'busy'. */
  function draw({ name, line, small, state = '', words }) {
    const size = name.length > 13 ? 21 : name.length > 9 ? 24 : 29;
    return `<svg viewBox="0 0 720 176" class="${state}" role="img" aria-label="${esc(words)}">
      <ellipse class="ground" cx="360" cy="166" rx="330" ry="7"/>
      <path class="pcb" d="${board}"/>${pins}${traces}<path class="pcb-edge" d="${board}"/>
      ${[24, 94, 164, 234].map(x => chip(x)).join('')}${chip(318, 22, 22)}
      <path class="trace flow" d="M360 88V122H372V137"/><path class="trace flow" d="M371 72H398"/>
      <circle class="halo" cx="354" cy="72" r="26"/>
      <rect class="spd" x="338" y="58" width="32" height="29" rx="3.5"/><text class="spd-text" x="354" y="76">SPD</text>
      <g><rect class="label" x="398" y="28" width="296" height="80" rx="4"/><rect class="label-band" x="398" y="28" width="7" height="80" rx="3"/>
      <text class="label-name" x="420" y="61" style="font-size:${size}px">${esc(name)}</text><text class="label-line" x="420" y="80">${esc(line)}</text><text class="label-small" x="420" y="97">${esc(small)}</text></g>
    </svg>`;
  }
  return { draw, esc };
})();
