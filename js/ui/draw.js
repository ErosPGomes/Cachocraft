// Ícones em canvas 2D para a barra e o inventário.

const TAU = Math.PI * 2;
export const Draw = (() => {
  function circle(ctx, x, y, r, fill) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
    if (fill) ctx.fillStyle = fill;
    ctx.fill();
  }
  function ellipse(ctx, x, y, rx, ry, rot, fill) {
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot || 0, 0, TAU);
    if (fill) ctx.fillStyle = fill;
    ctx.fill();
  }
  function rrect(ctx, x, y, w, h, r, fill) {
    ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
    if (fill) ctx.fillStyle = fill;
    ctx.fill();
  }
  function poly(ctx, pts, fill) {
    ctx.beginPath(); ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    ctx.closePath();
    if (fill) ctx.fillStyle = fill;
    ctx.fill();
  }
  function bone(ctx, x, y, len, r, fill, rot = 0) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    ctx.fillStyle = fill;
    const h = len / 2;
    ctx.fillRect(-h, -r * 0.55, len, r * 1.1);
    for (const sx of [-h, h]) for (const sy of [-r * 0.6, r * 0.6]) circle(ctx, sx, sy, r * 0.75);
    ctx.restore();
  }

  function item(ctx, id, x, y, s = 1, rot = 0) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.rotate(rot);
    switch (id) {
      case 'graveto':
        ctx.strokeStyle = '#7a4b22'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(-13, 2); ctx.lineTo(13, -2); ctx.moveTo(3, 0); ctx.lineTo(8, -7); ctx.stroke();
        ellipse(ctx, 9.5, -8.5, 3, 1.8, -0.6, '#5c9e3f');
        break;
      case 'racao':
        for (const [px, py, c] of [[-5, 1, '#9a6234'], [0, -2, '#c48a4e'], [5, 1, '#8a5428'], [-2, 3, '#b07a42'], [3, 3, '#a96d38'], [0, 1, '#d8b27a']])
          circle(ctx, px, py, 2.8, c);
        bone(ctx, 0, -5, 8, 2, '#efe2c4', -0.2);
        break;
      case 'petisco': bone(ctx, 0, 0, 13, 3.2, '#d9a066', 0.15); break;
      case 'osso': bone(ctx, 0, 0, 15, 3.4, '#f3ead7', -0.5); break;
      case 'kit_casinha':
        rrect(ctx, -9, -4, 18, 13, 1, '#c07a3e');
        poly(ctx, [-12, -3, 0, -12, 12, -3], '#c8432f');
        rrect(ctx, -3, 1, 6, 8, 2, '#3b2416');
        break;
      case 'cenoura': {
        ctx.rotate(-.75);
        for (const [a, c] of [[-.55, '#4f9a35'], [.55, '#4f9a35'], [-.25, '#6cb845'], [.25, '#6cb845'], [0, '#7fcb55']]) { ctx.save(); ctx.translate(7, 0); ctx.rotate(a); ellipse(ctx, 4, 0, 5, 1.7, 0, c); ctx.restore(); }
        const g = ctx.createLinearGradient(0, -5, 0, 5); g.addColorStop(0, '#ffa94d'); g.addColorStop(.55, '#ee7f22'); g.addColorStop(1, '#c95f12');
        ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-12, 0); ctx.bezierCurveTo(-8, -3.4, 0, -5.4, 5, -4.8); ctx.quadraticCurveTo(8.6, -4, 8.6, 0); ctx.quadraticCurveTo(8.6, 4, 5, 4.8); ctx.bezierCurveTo(0, 5.4, -8, 3.4, -12, 0); ctx.fill();
        ctx.strokeStyle = 'rgba(150,62,8,.55)'; ctx.lineWidth = .8; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(3.5, -4.4); ctx.quadraticCurveTo(4.4, -3, 4, -1.4); ctx.moveTo(-1, 4.2); ctx.quadraticCurveTo(-.2, 2.8, -.7, 1.4); ctx.moveTo(-4.6, -3); ctx.quadraticCurveTo(-4, -2, -4.4, -.8); ctx.stroke();
        ellipse(ctx, 1, -2.7, 3.4, .8, .05, 'rgba(255,255,255,.4)');
        break;
      }
      case 'maca':
        circle(ctx, 0, 0, 6.5, '#d8323c');
        circle(ctx, -2.2, -2.2, 1.6, 'rgba(255,255,255,0.45)');
        ctx.strokeStyle = '#5a3a1e'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(1, -9); ctx.stroke();
        ellipse(ctx, 3.5, -8, 3, 1.5, -0.4, '#4caa3a');
        break;
      case 'chocolate':
        rrect(ctx, -10, -6, 20, 12, 2, '#5a3220');
        ctx.strokeStyle = '#3e2214'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(0, 6); ctx.moveTo(5, -6); ctx.lineTo(5, 6); ctx.moveTo(-10, 0); ctx.lineTo(10, 0); ctx.stroke();
        rrect(ctx, -10, -6.5, 9, 13, 2, '#c9302c');
        ctx.fillStyle = '#e8e2d8'; ctx.fillRect(-2, -6.5, 1.5, 13);
        break;
      case 'uva':
        ctx.strokeStyle = '#5a3a1e'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(1, -11); ctx.stroke();
        for (const [px, py] of [[-4, -5], [0, -5.5], [4, -5], [-2, -1.5], [2, -1.5], [0, 2], [-5, -1.5], [5, -1.5]])
          circle(ctx, px, py, 2.9, '#7b3f8c');
        circle(ctx, -1, -6, 1, 'rgba(255,255,255,0.5)');
        break;
      case 'cebola':
        ellipse(ctx, 0, 0, 6.5, 6, 0, '#c78bb5');
        poly(ctx, [-2, -5, 2, -5, 0, -11], '#c78bb5');
        ctx.strokeStyle = 'rgba(120,50,100,0.5)'; ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.moveTo(-3, -4); ctx.quadraticCurveTo(-5, 0, -3, 5); ctx.moveTo(3, -4); ctx.quadraticCurveTo(5, 0, 3, 5); ctx.stroke();
        ctx.strokeStyle = '#e8dccc'; ctx.beginPath(); ctx.moveTo(-1, 6); ctx.lineTo(-2, 8); ctx.moveTo(1, 6); ctx.lineTo(2, 8); ctx.stroke();
        break;
      case 'biscoito':
        ellipse(ctx, 0, 2, 8, 3.5, 0, '#3a2418');
        rrect(ctx, -7.5, -1.5, 15, 2.6, 1, '#f5efe3');
        ellipse(ctx, 0, -2.5, 8, 3.5, 0, '#4a2e1f');
        circle(ctx, -3, -3, 0.8, '#2a180f'); circle(ctx, 2, -2, 0.8, '#2a180f');
        break;
      case 'cafe':
        rrect(ctx, -6, -6, 11, 11, 2, '#f4f1ec');
        ellipse(ctx, -0.5, -6, 5.5, 1.8, 0, '#6b3f22');
        ctx.strokeStyle = '#f4f1ec'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(6, -1, 3, -1.3, 1.3); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(-2, -9); ctx.quadraticCurveTo(-4, -12, -1, -15); ctx.stroke();
        break;
      case 'abacate':
        ellipse(ctx, 0, 0, 6.5, 8.5, 0.2, '#3f6b2a');
        ellipse(ctx, 0, 0.5, 5, 7, 0.2, '#cfdc7a');
        circle(ctx, 0.5, 2, 3.2, '#7a4a26');
        break;
      case 'chiclete':
        rrect(ctx, -8, -4.5, 16, 9, 3, '#ff8cc6');
        rrect(ctx, -4, -4.5, 8, 9, 0, '#ffffff');
        ctx.fillStyle = '#ff5fa8'; ctx.font = 'bold 5px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('XIL', 0, 0.5);
        break;
      case 'jarra':
        rrect(ctx, -6, -9, 12, 16, 3, 'rgba(120,190,240,0.85)');
        rrect(ctx, -5, -2, 10, 8, 2, '#3a8ee0');
        ctx.strokeStyle = 'rgba(120,190,240,0.95)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(7, -2, 3.5, -1.4, 1.4); ctx.stroke();
        break;
      case 'coin':
        bone(ctx, 0, 0, 12, 3.4, '#f2c230', -0.35);
        bone(ctx, -0.5, -0.8, 10, 2, '#ffe27a', -0.35);
        break;
    }
    ctx.restore();
  }

  function heart(ctx, x, y, s, fill) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    ctx.fillStyle = fill;
    ctx.beginPath(); ctx.moveTo(0, 3);
    ctx.bezierCurveTo(-6, -2, -4, -8, 0, -4.5);
    ctx.bezierCurveTo(4, -8, 6, -2, 0, 3);
    ctx.fill(); ctx.restore();
  }

  // Símbolo do kit de poder; com `badge`, desenha a maletinha em volta (ícone do inventário).
  function power(ctx, id, color, S, badge) {
    ctx.save(); ctx.scale(S / 32, S / 32);
    if (badge) { ctx.strokeStyle = '#f4f1ea'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(16, 7.5, 4, Math.PI, 0); ctx.stroke(); rrect(ctx, 2, 7, 28, 22, 4, color); } else { ctx.fillStyle = color; ctx.fillRect(0, 0, 32, 32); }
    const y = badge ? 18 : 16;
    circle(ctx, 16, y, 9, '#fffdf7'); ctx.translate(16, y); ctx.fillStyle = color; ctx.strokeStyle = color;
    if (id === 'cura') { ctx.fillRect(-2, -6, 4, 12); ctx.fillRect(-6, -2, 12, 4); }
    else if (id === 'visao') { ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-7, 0); ctx.quadraticCurveTo(0, -7.5, 7, 0); ctx.quadraticCurveTo(0, 7.5, -7, 0); ctx.stroke(); circle(ctx, 0, 0, 2.7, color); circle(ctx, 1, -1, .8, '#fff'); }
    else if (id === 'voar') for (const s of [-1, 1]) for (let i = 0; i < 3; i++) ellipse(ctx, s * (4 - i * .5), -2.4 + i * 2.3, 3.6 - i * .7, 1.2, -s * .45, color);
    else { rrect(ctx, -4, -1, 8, 1.9, .5, color); for (const s of [-1, 1]) { rrect(ctx, s * 4.4 - 1.1, -4.2, 2.2, 8.4, .8, color); rrect(ctx, s * 6.6 - .7, -2.5, 1.4, 5, .6, color); } }
    ctx.restore();
  }

  return { item, heart, power };
})();
