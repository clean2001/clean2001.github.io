// 9줄 바둑 규칙 + MCTS 상대 + 수 해설. 페이지와 Web Worker가 같은 코드를 쓴다.
function GoEngine() {
  const N = 9, W = N + 2, S = W * W, B = 1, WH = 2, WALL = 3, PASS = 0;
  const pt = (x, y) => (y + 1) * W + x + 1, X = p => p % W - 1, Y = p => (p / W | 0) - 1;
  const D4 = [1, -1, W, -W], DG = [W + 1, W - 1, -W + 1, -W - 1];
  const PTS = []; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) PTS.push(pt(x, y));
  const line = p => Math.min(X(p), Y(p), N - 1 - X(p), N - 1 - Y(p)) + 1;
  const dist = (a, b) => Math.abs(X(a) - X(b)) + Math.abs(Y(a) - Y(b));
  let seed = (Date.now() ^ 0x5bd1e995) | 1;
  const rnd = n => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) % n; };
  const setSeed = v => { seed = v | 1; };

  // ---------- 상태: 가상 활로 수(pl), 합(ps), 제곱합(pq)으로 단수를 바로 판별 ----------
  function empty() {
    const s = { b: new Int8Array(S).fill(WALL), g: new Int16Array(S), nx: new Int16Array(S), sz: new Int16Array(S),
      pl: new Int32Array(S), ps: new Int32Array(S), pq: new Int32Array(S), em: new Int16Array(81), at: new Int16Array(S),
      ne: 0, ko: 0, cap: [0, 0, 0] }; // cap[c] = c가 따낸 돌 수
    for (const p of PTS) { s.b[p] = 0; s.at[p] = s.ne; s.em[s.ne++] = p; }
    return s;
  }
  function copyTo(a, s) {
    for (const k of ['b', 'g', 'nx', 'sz', 'pl', 'ps', 'pq', 'em', 'at']) a[k].set(s[k]);
    a.ne = s.ne; a.ko = s.ko; a.cap[1] = s.cap[1]; a.cap[2] = s.cap[2]; return a;
  }
  const clone = s => copyTo(empty(), s);
  const inAtari = (s, g) => s.pl[g] * s.pq[g] === s.ps[g] * s.ps[g];
  function legal(s, p, c) {
    if (p === PASS) return true;
    if (s.b[p] !== 0 || p === s.ko) return false;
    for (const d of D4) {
      const q = p + d, v = s.b[q];
      if (v === 0) return true;
      if (v === WALL) continue;
      if (v === c ? !inAtari(s, s.g[q]) : inAtari(s, s.g[q])) return true;
    }
    return false;
  }
  function play(s, p, c) {
    s.ko = 0; if (p === PASS) return 0;
    const { b, g, nx, sz, pl, ps, pq, em, at } = s, e = 3 - c;
    const i = at[p], l = em[--s.ne]; em[i] = l; at[l] = i;
    b[p] = c; g[p] = p; nx[p] = p; sz[p] = 1; pl[p] = ps[p] = pq[p] = 0;
    for (const d of D4) {
      const q = p + d, v = b[q];
      if (v === 0) { pl[p]++; ps[p] += q; pq[p] += q * q; }
      else if (v !== WALL) { const h = g[q]; pl[h]--; ps[h] -= p; pq[h] -= p * p; }
    }
    for (const d of D4) {
      const q = p + d; if (b[q] !== c) continue;
      let a = g[p], h = g[q]; if (a === h) continue;
      if (sz[a] < sz[h]) { const t = a; a = h; h = t; }
      let r = h; do { g[r] = a; r = nx[r]; } while (r !== h);
      const t = nx[a]; nx[a] = nx[h]; nx[h] = t;
      sz[a] += sz[h]; pl[a] += pl[h]; ps[a] += ps[h]; pq[a] += pq[h];
    }
    let n = 0, lone = 0;
    for (const d of D4) {
      const q = p + d; if (b[q] !== e || pl[g[q]] !== 0) continue;
      const h = g[q], st = []; let r = h; do { st.push(r); r = nx[r]; } while (r !== h);
      for (const r of st) { b[r] = 0; at[r] = s.ne; em[s.ne++] = r; }
      for (const r of st) for (const dd of D4) { const z = r + dd; if (b[z] === 1 || b[z] === 2) { const k = g[z]; pl[k]++; ps[k] += r; pq[k] += r * r; } }
      n += st.length; lone = h;
    }
    s.cap[c] += n;
    if (n === 1 && sz[g[p]] === 1 && pl[g[p]] === 1) s.ko = lone;
    return n;
  }
  function stones(s, p) { const o = []; const h = s.g[p]; let r = h; do { o.push(r); r = s.nx[r]; } while (r !== h); return o; }
  function libs(s, p) { const o = new Set(); for (const r of stones(s, p)) for (const d of D4) if (s.b[r + d] === 0) o.add(r + d); return [...o]; }
  function isEye(s, p, c) {
    for (const d of D4) { const v = s.b[p + d]; if (v !== c && v !== WALL) return false; }
    let bad = 0, edge = 0;
    for (const d of DG) { const v = s.b[p + d]; if (v === WALL) edge = 1; else if (v === 3 - c) bad++; }
    return bad + edge < 2;
  }
  // 두고 나서 활로가 하나뿐인가 (따내는 수는 제외). 그렇다면 덩어리 크기를 돌려준다.
  function selfAtari(s, p, c) {
    let l1 = 0, size = 1; const seen = [];
    for (const d of D4) {
      const q = p + d, v = s.b[q];
      if (v === 0) { if (l1 && l1 !== q) return 0; l1 = q; }
      else if (v === 3 - c && inAtari(s, s.g[q])) return 0;
    }
    for (const d of D4) {
      const q = p + d; if (s.b[q] !== c || seen.includes(s.g[q])) continue;
      const h = s.g[q]; seen.push(h); size += s.sz[h];
      if (inAtari(s, h)) continue;
      let r = h; do { for (const dd of D4) { const z = r + dd; if (z !== p && s.b[z] === 0) { if (l1 && l1 !== z) return 0; l1 = z; } } r = s.nx[r]; } while (r !== h);
    }
    return size;
  }

  // ---------- 축 읽기 ----------
  let budget = 0;
  function attack(s, a) { // 상대 차례에 a의 덩어리를 잡는 첫 수 (없으면 0)
    const c = s.b[a], e = 3 - c, l = libs(s, a);
    if (l.length === 1) return legal(s, l[0], e) ? l[0] : 0;
    if (l.length > 2 || --budget < 0) return 0;
    for (const m of l) {
      if (!legal(s, m, e) || selfAtari(s, m, e)) continue;
      const t = clone(s); play(t, m, e);
      if (libs(t, a).length === 1 && !escape(t, a)) return m;
    }
    return 0;
  }
  function escape(s, a) { // 단수에 몰린 a를 살리는 수
    const c = s.b[a], l = libs(s, a), tries = new Set();
    for (const r of stones(s, a)) for (const d of D4) if (s.b[r + d] === 3 - c && inAtari(s, s.g[r + d])) tries.add(libs(s, r + d)[0]);
    for (const m of l) tries.add(m);
    if (--budget < 0) return l[0] || 1;
    for (const m of tries) {
      if (!legal(s, m, c)) continue;
      const t = clone(s); play(t, m, c); const k = libs(t, a).length;
      if (k > 2 || (k === 2 && !attack(t, a))) return m;
    }
    return 0;
  }
  const canCatch = (s, a) => { budget = 300; return attack(s, a); };
  const canSave = (s, a) => { budget = 300; return escape(s, a); };
  function groups(s, c) { const o = []; for (const p of PTS) if (s.b[p] === c && s.g[p] === p) o.push(p); return o; }

  // ---------- 무작위 대국 ----------
  function pick(s, c, last) {
    if (last) {
      const h = s.g[last];
      if (s.b[last] === 3 - c && inAtari(s, h) && rnd(10) < 9) { const m = s.ps[h] / s.pl[h]; if (legal(s, m, c)) return m; }
      for (const d of D4) {
        const q = last + d; if (s.b[q] !== c || !inAtari(s, s.g[q]) || rnd(10) === 0) continue;
        for (const r of stones(s, q)) for (const dd of D4) { const z = r + dd; if (s.b[z] === 3 - c && inAtari(s, s.g[z])) { const m = s.ps[s.g[z]] / s.pl[s.g[z]]; if (legal(s, m, c)) return m; } }
        const m = s.ps[s.g[q]] / s.pl[s.g[q]];
        if (legal(s, m, c) && !selfAtari(s, m, c)) return m;
      }
      if (rnd(3) === 0) { const m = last + (rnd(2) ? D4 : DG)[rnd(4)]; if (s.b[m] === 0 && legal(s, m, c) && !isEye(s, m, c) && !selfAtari(s, m, c)) return m; }
    }
    const n = s.ne; if (!n) return PASS;
    let i = rnd(n), back = 0;
    for (let k = 0; k < n; k++, i = i + 1 === n ? 0 : i + 1) {
      const p = s.em[i];
      if (!legal(s, p, c) || isEye(s, p, c)) continue;
      const z = selfAtari(s, p, c);
      if (z) { if (z < 5 && !back) back = p; continue; }
      return p;
    }
    return back;
  }
  function rollout(s, c, last, amaf) {
    let passes = 0;
    for (let k = 0; k < 180 && passes < 2; k++) {
      const m = pick(s, c, last); play(s, m, c);
      if (m) { passes = 0; if (!amaf[m]) amaf[m] = c; } else passes++;
      last = m; c = 3 - c;
    }
  }
  function area(s, own) {
    let sc = 0;
    for (const p of PTS) {
      let v = s.b[p];
      if (!v) { let a = 0, w = 0; for (const d of D4) { if (s.b[p + d] === 1) a = 1; if (s.b[p + d] === 2) w = 1; } v = a && !w ? 1 : w && !a ? 2 : 0; }
      if (v === 1) { sc++; own[p]++; } else if (v === 2) { sc--; own[p]--; }
    }
    return sc;
  }

  // ---------- MCTS (RAVE + 간단한 사전 지식) ----------
  function replay(moves) { const s = empty(); let c = 1, diff = 0; for (const m of moves) { play(s, m, c); if (m) diff += c === 1 ? 1 : -1; c = 3 - c; } return { s, c, diff, last: moves[moves.length - 1] || 0 }; }
  function expand(nd, s, c, last, ply, prevPass) {
    const k = []; const near = 81 - s.ne;
    for (let i = 0; i < s.ne; i++) {
      const p = s.em[i]; if (!legal(s, p, c) || isEye(s, p, c)) continue;
      let q = .5, cap = 0, sv = 0, at = 0;
      for (const d of D4) {
        const z = p + d, v = s.b[z];
        if (v === 3 - c) { if (inAtari(s, s.g[z])) cap += s.sz[s.g[z]]; else if (libs(s, z).length === 2) at = 1; }
        else if (v === c && inAtari(s, s.g[z])) sv += s.sz[s.g[z]];
      }
      const sa = selfAtari(s, p, c);
      if (cap) q += .22 + Math.min(.15, cap * .04);
      if (sv && !sa) q += .18 + Math.min(.12, sv * .03);
      if (at && !sa) q += .06;
      if (sa) q -= .3;
      if (last && dist(p, last) <= 2) q += .06;
      const l = line(p);
      if (l <= 2 && !cap && !sv) { let any = 0; for (const r of PTS) if (s.b[r] && dist(p, r) <= 2) { any = 1; break; } if (!any) q -= l === 1 ? .25 : .08; else if (l === 1 && near < 25) q -= .12; }
      else if (near < 12 && l >= 3) q += .05;
      k.push({ m: p, n: 0, w: 0, sc: 0, rn: 10, rw: 10 * Math.max(.05, Math.min(.95, q)), k: null });
    }
    if (!k.length || ply > 24 || prevPass) k.push({ m: PASS, n: 0, w: 0, sc: 0, rn: 10, rw: 4.5, k: null });
    nd.k = k;
  }
  function search(moves) {
    const R = replay(moves), root = { m: -1, n: 0, w: 0, sc: 0, k: null }, own = new Int32Array(S), t = empty(), amaf = new Int8Array(S);
    const passed = moves.length > 0 && !moves[moves.length - 1];
    expand(root, R.s, R.c, R.last, moves.length, passed);
    function once() {
      copyTo(t, R.s); let c = R.c, nd = root, diff = R.diff, last = R.last, passes = passed ? 1 : 0; const path = [root], col = [];
      while (nd.k && passes < 2) {
        let best = null, bv = -1;
        for (const ch of nd.k) {
          const be = Math.sqrt(600 / (3 * ch.n + 600)), q = ch.n ? ch.w / ch.n : 0, v = (ch.n ? (1 - be) * q : 0) + (ch.n ? be : 1) * (ch.rw / ch.rn) + .12 * Math.sqrt(Math.log(nd.n + 2) / (ch.n + 1)) + rnd(100) * 1e-6;
          if (v > bv) { bv = v; best = ch; }
        }
        nd = best; play(t, nd.m, c); if (nd.m) { diff += c === 1 ? 1 : -1; passes = 0; } else passes++;
        path.push(nd); col.push(c); last = nd.m; c = 3 - c;
        if (!nd.k && nd.n >= 6 && passes < 2) { expand(nd, t, c, last, moves.length + path.length - 1, !nd.m); }
      }
      amaf.fill(0); rollout(t, c, last, amaf);
      const sc = area(t, own) - diff, v = .5 * (sc > 0 ? 1 : sc < 0 ? 0 : .5) + .5 * Math.max(0, Math.min(1, .5 + sc / 60));
      for (let i = path.length - 1; i >= 0; i--) {
        const x = path[i], mv = i ? col[i - 1] : 3 - R.c; x.n++; x.sc += sc; x.w += mv === 1 ? v : 1 - v;
        if (x.k) { const tm = i < col.length ? col[i] : c; for (const ch of x.k) if (ch.m && amaf[ch.m] === tm) { ch.rn++; ch.rw += tm === 1 ? v : 1 - v; } }
        if (i && x.m) amaf[x.m] = mv;
      }
    }
    return {
      run(n) { for (let i = 0; i < n; i++) once(); }, get n() { return root.n; },
      result() {
        let k = root.k.filter(c => c.n).map(c => ({ m: c.m, n: c.n, score: c.sc / c.n, v: c.w / c.n })).sort((a, b) => b.n - a.n);
        // 흑백 경계가 다 막혔을 때만 '한 수 쉬기'를 후보로 삼는다
        const ow = Array.from(own, v => v / root.n), r = count(R.s, guessDead(R.s, ow, .6)), open = PTS.filter(p => r.terr[p] === 0).length;
        const settled = moves.length > 110 || (moves.length > 20 && open <= 3);
        if (!settled && k.some(c => c.m)) k = k.filter(c => c.m);
        return { settled, n: root.n, c: R.c, best: k[0].m, score: k[0].score, kids: k.slice(0, 20), pass: k.find(x => !x.m) || null, own: ow };
      }
    };
  }

  // 수를 둔 뒤의 국면을 따로 읽어 점수를 낸다. 늘 상대 차례에서 재므로 서로 공평하게 비교된다.
  function after(moves, m, n) { const q = search([...moves, m]); q.run(n); return q.result(); }

  // ---------- 상대의 수 고르기 ----------
  function choose(moves, A, level, n = 1500) {
    const R = replay(moves), sg = A.c === 1 ? 1 : -1, k = A.kids, top = k[0];
    if (!top.m) return PASS;
    const last = moves[moves.length - 1];
    if (A.settled && sg * (after(moves, top.m, n).score - after(moves, PASS, n).score) < .7) return PASS;
    if (level === 'hard') return top.m;
    if (level === 'first' && rnd(100) < 40) { // 입문 상대는 가끔 급한 곳을 못 보고 근처에 둔다
      const near = R.s.em.slice(0, R.s.ne).filter(p => legal(R.s, p, A.c) && !isEye(R.s, p, A.c) && !selfAtari(R.s, p, A.c) && line(p) > 1 && Math.abs(A.own[p]) < .8 && PTS.some(q => R.s.b[q] && dist(p, q) <= 3));
      if (near.length) return near[rnd(near.length)];
    }
    const [tol, temp] = level === 'first' ? [16, 9] : [6, 3];
    const c = k.filter(x => x.m && x.n >= Math.max(8, A.n * .006) && sg * (top.score - x.score) <= tol && (x === top || !selfAtari(R.s, x.m, A.c)) && (moves.length > 16 || line(x.m) > 1));
    if (!c.length) return top.m;
    const w = c.map(x => Math.exp(-Math.max(0, sg * (top.score - x.score)) / temp)); let r = rnd(1e6) / 1e6 * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < c.length; i++) if ((r -= w[i]) <= 0) return c[i].m;
    return top.m;
  }

  // ---------- 해설 ----------
  function facts(s, p, c) {
    if (!p) return { cap: 0, save: 0, atari: 0, join: 0, self: 0, t: clone(s) };
    const e = 3 - c, t = clone(s), f = { cap: 0, save: 0, atari: 0, join: 0, self: 0, t };
    const own = new Set(), weak = new Set();
    for (const d of D4) if (s.b[p + d] === c) { own.add(s.g[p + d]); }
    for (const g of groups(s, c)) if (inAtari(s, g)) weak.add(g);
    f.cap = play(t, p, c); f.self = !f.cap && libs(t, p).length === 1 ? t.sz[t.g[p]] : 0;
    for (const g of weak) if (libs(t, g).length > 1 && !canCatch(t, g)) f.save += s.sz[g];
    const seen = new Set();
    for (const d of D4) { const q = p + d; if (t.b[q] === e && !seen.has(t.g[q])) { seen.add(t.g[q]); if (inAtari(t, t.g[q])) { f.atari += t.sz[t.g[q]]; } } }
    f.join = own.size > 1 ? own.size : 0;
    return f;
  }
  const NAME = '가나다라마바사아자', name = p => p ? NAME[X(p)] + (Y(p) + 1) : '한 수 쉬기';
  const eun = p => name(p) + ('136780'.includes(Y(p) + 1) ? '은' : '는');
  function reason(s, p, c, own, ply) {
    if (!p) return '이제 더 둘 곳이 없으니 한 수 쉬고 끝내도 돼요.';
    const f = facts(s, p, c), n = name(p);
    if (f.cap) return `${n}에 두면 백돌 ${f.cap}개를 따낼 수 있어요.`;
    if (f.save) return `${n}에 두면 단수에 몰린 내 돌 ${f.save}개를 구할 수 있어요.`;
    for (const g of groups(s, c)) if (!inAtari(s, g) && canCatch(s, g) && !(f.t.b[g] === c && canCatch(f.t, g))) return `${n}에 두면 곧 잡힐 뻔한 내 돌 ${s.sz[g]}개를 미리 지켜요.`;
    for (const g of groups(s, 3 - c)) if (f.t.b[g] === 3 - c && libs(f.t, g).length === 1 && !canSave(f.t, g)) return `${n}에 두면 백돌 ${s.sz[g]}개가 달아날 길이 없어져요.`;
    if (f.atari && !f.self) return `${n}에 두면 백돌 ${f.atari}개가 단수가 돼요.`;
    if (f.join) return `${n}에 두면 떨어진 내 돌이 한 덩어리로 이어져요.`;
    let near = 0, mine = 0, his = 0; for (const q of PTS) if (dist(p, q) <= 2) { if (s.b[q]) near++; if (s.b[q] === c) mine++; if (s.b[q] === 3 - c) his++; }
    if (ply < 14 && near <= 1) return `${n} 주변은 아직 비어 있어서 집을 넓히기 좋아요.`;
    if (mine && his) return `${eun(p)} 흑과 백이 맞닿은 경계라서, 먼저 두는 쪽이 집을 더 챙겨요.`;
    if (his) return `${n}에 두면 백집이 커지는 것을 막을 수 있어요.`;
    return `${n}에 두면 내 집이 될 곳을 넓힐 수 있어요.`;
  }
  // before: 이 수를 두기 전까지의 수순, A: 두기 전 분석, Z: 둔 뒤 분석
  function judge(before, m, A, Z, Zb) {
    const { s, c } = replay(before), e = 3 - c, sg = c === 1 ? 1 : -1, ply = before.length;
    // 초반은 자리마다 차이가 작고 계산 오차가 커서 4집까지는 봐준다
    const loss = m === A.best ? 0 : Math.max(0, sg * (Zb.score - Z.score) - (ply < 12 ? 4 : 0));
    const say = [], out = { m, loss, best: A.best, cat: '', g: loss < 2.5 ? 'good' : loss < 5 ? 'ok' : loss < 10 ? 'weak' : 'bad' };
    const worse = g => { const o = ['good', 'ok', 'weak', 'bad']; if (o.indexOf(out.g) < o.indexOf(g)) out.g = g; };
    if (!m) {
      if (loss < 2.5 && A.settled) { out.g = 'good'; say.push('더 둘 곳이 거의 없을 때 잘 쉬었어요.'); } else { out.cat = 'pass'; worse('ok'); say.push('아직 집을 늘리거나 돌을 지킬 자리가 남아 있어요. 쉬면 백이 연달아 두는 셈이에요.'); }
    } else {
      const f = facts(s, m, c), t = f.t, bad = [], good = [];
      // 추천 수가 실제로 해결하는 문제만 이유로 든다
      const fb = facts(s, A.best, c), fixes = g => fb.t.b[g] === c && !inAtari(fb.t, g) && !canCatch(fb.t, g);
      const catchable = groups(s, e).filter(g => inAtari(s, g) && legal(s, libs(s, g)[0], c));
      if (f.cap) good.push(`백돌 ${f.cap}개를 따냈어요. 활로를 모두 막은 결과예요.`);
      if (f.save) good.push(`단수에 몰렸던 내 돌 ${f.save}개를 구했어요.`);
      if (f.self && loss >= 1.5) { bad.push(['self', `방금 둔 돌이 활로가 1개뿐이에요. 백이 한 번 더 두면 ${f.self}개가 잡혀요.`]); }
      for (const g of groups(t, c)) {
        if (g === t.g[m]) continue;
        if (inAtari(t, g) && legal(t, libs(t, g)[0], e)) { if (loss >= 1.5 && s.b[g] === c && fixes(g)) bad.push(['ignore', `내 돌 ${t.sz[g]}개가 단수인데 그대로 남아 있어요. 백이 따낼 수 있어요.`]); }
        else if (loss >= 2.5 && s.b[g] === c && fixes(g) && canCatch(t, g)) bad.push(['weak', `활로가 2개뿐인 내 돌 ${t.sz[g]}개가 위험해요. 백이 몰기 시작하면 달아나기 어려워요.`]);
      }
      if (!f.self && loss >= 2.5 && !inAtari(t, t.g[m]) && canCatch(t, m)) bad.push(['weak', `방금 둔 돌은 활로가 2개뿐이라 백이 몰면 잡힐 수 있어요.`]);
      const missed = catchable.filter(g => t.b[g] === e && fb.t.b[g] !== e);
      if (missed.length && loss >= 2 && !f.cap && fb.cap) bad.push(['miss', `단수였던 백돌 ${missed.reduce((a, g) => a + s.sz[g], 0)}개를 따낼 기회를 놓쳤어요.`]);
      const o = A.own[m] * sg, quiet = !f.cap && !f.save && !f.atari && !f.join;
      if (quiet && ply > 24 && o > .85 && loss >= .5) { bad.push(['fill', '이미 내 집인 곳에 두었어요. 내 집을 메우면 한 집이 줄어요.']); worse('ok'); }
      if (quiet && !f.self && ply > 16 && o < -.85 && loss >= .8) bad.push(['deep', '백집 안쪽이라 여기 둔 돌은 두 집을 내고 살기 어려워요.']);
      if (quiet && ply < 16 && line(m) === 1) { bad.push(['edge', '첫 번째 줄은 바둑판 끝이라 초반에는 집이 거의 늘지 않아요.']); worse('ok'); }
      if (f.atari && !f.self) good.push(`백돌 ${f.atari}개를 단수로 몰았어요. 활로가 1개 남았어요.`);
      if (f.join && !f.save) good.push('떨어져 있던 내 돌을 한 덩어리로 이었어요. 이어진 돌은 활로를 함께 써서 튼튼해요.');
      if (bad.length) { const bb = bad[0]; out.cat = bb[0]; if (/self|ignore|miss/.test(bb[0]) && loss >= 3) worse('weak'); else if (bb[0] !== 'fill') worse('ok'); say.push(bb[1]); if (good.length && out.g === 'ok') say.unshift(good[0]); }
      else if (good.length && /good|ok/.test(out.g)) say.push(good[0]);
      if (!say.length) {
        if (out.g === 'good') say.push(ply < 10 ? (line(m) >= 3 ? '집을 넓히기 좋은 자리예요. 초반에는 이렇게 세 번째 줄보다 안쪽부터 두면 좋아요.' : '나쁘지 않아요. 초반에는 조금 더 안쪽에 두면 집이 더 커져요.') : D4.some(d => s.b[m + d] === e) ? '백돌에 바로 붙여 활로를 줄이고 집의 경계를 정했어요.' : D4.concat(DG).some(d => s.b[m + d] === c) ? '내 돌 가까이에 두어 모양이 튼튼해졌어요.' : '내 돌이 뻗어 나갈 자리를 넓혔어요.');
        else { out.cat = 'big'; say.push(out.g === 'ok' ? '둘 만한 수예요. 조금 더 큰 자리가 있었어요.' : '이 수보다 더 급한 자리가 있었어요.'); }
      }
      out.good = !!good.length && out.g === 'good';
    }
    if (out.g !== 'good' && A.best !== m) say.push(reason(s, A.best, c, A.own, ply));
    out.text = say.join(' '); return out;
  }
  function whyNot(s, p, c) { return s.b[p] ? '이미 돌이 있는 자리예요.' : p === s.ko ? '패예요. 방금 따낸 자리는 바로 되따낼 수 없어요. 다른 곳에 한 번 둔 다음 둘 수 있어요.' : legal(s, p, c) ? '' : '착수금지 자리예요. 놓자마자 활로가 0개이고 따낼 백돌도 없어요.'; }

  // ---------- 계가 (한국식: 집 - 메워지는 집) ----------
  function guessDead(s, own, th = .3) { const d = []; for (const c of [1, 2]) for (const g of groups(s, c)) { const st = stones(s, g); const v = st.reduce((a, p) => a + own[p], 0) / st.length; if ((c === 1 ? v : -v) < -th) d.push(...st); } return d; }
  function count(s, dead) {
    const D = new Set(dead), v = p => D.has(p) ? 0 : s.b[p], terr = {}, seen = new Set(), r = { terr, B: 0, W: 0, deadB: 0, deadW: 0 };
    for (const p of D) s.b[p] === 1 ? r.deadB++ : r.deadW++;
    for (const p of PTS) {
      if (v(p) || seen.has(p)) continue;
      const reg = [p]; let tb = 0, tw = 0; seen.add(p);
      for (let i = 0; i < reg.length; i++) for (const d of D4) { const q = reg[i] + d, z = v(q); if (z === 1) tb = 1; else if (z === 2) tw = 1; else if (z === 0 && !seen.has(q)) { seen.add(q); reg.push(q); } }
      const o = tb && !tw ? 1 : tw && !tb ? 2 : 0;
      for (const q of reg) { terr[q] = o; if (o === 1) r.B++; if (o === 2) r.W++; }
    }
    r.lostB = s.cap[2] + r.deadB; r.lostW = s.cap[1] + r.deadW; r.b = r.B - r.lostB; r.w = r.W - r.lostW; r.diff = r.b - r.w; return r;
  }
  return { N, W, PASS, PTS, D4, pt, X, Y, line, empty, clone, legal, play, libs, stones, groups, inAtari, isEye, selfAtari, canCatch, canSave, replay, search, after, choose, facts, reason, judge, whyNot, guessDead, count, name, setSeed };
}

// 상대의 머리. Worker 안에서 돌고, Worker를 못 쓰면 페이지에서 그대로 돈다.
function GoBrain(E, post) {
  let c = null, timer = 0; // c: 지금 미리 읽고 있는 국면
  const load = moves => { const key = moves.join(); if (!c || c.key !== key) c = { key, moves, q: E.search(moves), zb: null, best: -1 }; return c; };
  const need = (q, n) => { if (q.n < n) q.run(n - q.n); };
  const zbest = best => { if (c.best !== best) { c.best = best; c.zb = E.search([...c.moves, best]); } return c.zb; };
  function ponder() {
    if (c.q.n < 4000) c.q.run(200);
    else { const z = zbest(c.q.result().best); if (z.n >= 2000) return; z.run(200); }
    timer = setTimeout(ponder, 0);
  }
  return d => {
    clearTimeout(timer);
    if (d.kind === 'ponder') { load(d.moves); return ponder(); }
    if (d.kind === 'hint') {
      load(d.moves); need(c.q, 2500); const A = c.q.result(), R = E.replay(d.moves);
      post({ id: d.id, kind: 'hint', m: A.best, text: E.reason(R.s, A.best, R.c, A.own, d.moves.length) }); return ponder();
    }
    if (d.kind === 'turn') {
      load(d.moves); need(c.q, 2500); const A = c.q.result(), next = [...d.moves, d.m];
      const z = E.search(next); need(z, 2000); const zb = zbest(A.best); need(zb, 2000);
      const Z = z.result(); post({ id: d.id, kind: 'note', note: E.judge(d.moves, d.m, A, Z, zb.result()), score: (A.score + Z.score) / 2 });
      if (d.end) return;
      if (d.level === 'hard') need(z, 6000);
      return post({ id: d.id, kind: 'move', m: E.choose(next, z.result(), d.level, 1200) });
    }
    if (d.kind === 'dead') { const q = E.search(d.moves.slice(0, -2)); q.run(2000); post({ id: d.id, kind: 'dead', dead: E.guessDead(E.replay(d.moves).s, q.result().own) }); }
  };
}
if (typeof module !== 'undefined') module.exports = GoEngine;
