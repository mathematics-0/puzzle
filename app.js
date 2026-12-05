// ============================================================
//  Area Puzzle Generator  –  app.js  v3
//  改善点:
//    ① ターゲット選定: 面積の引き算だけでは解けない問題を優先
//    ② 分割: 親の方向と逆方向(垂直交互)を強制し、グリッド状を排除
//    ③ 解答表示: 途中の導出値をオレンジ色でオーバーレイ
// ============================================================

class RectNode {
  constructor(id, x, y, w, h, parentSplit = null) {
    this.id = id;
    this.x = x; this.y = y;
    this.w = w; this.h = h;
    this.area = w * h;
    this.isLeaf     = true;
    this.split      = null;       // 'V' | 'H'
    this.parentSplit = parentSplit; // 親の分割方向（逆方向バイアスに使用）
    this.children   = [];
  }
}

class PuzzleEngine {
  constructor(W = 40, H = 40) {
    this.W = W; this.H = H;
    this._nid = 0;
  }

  // ────────────────────────────────────────────────
  //  ② BSP生成: 過剰に分割してから結合することで「端と端がくっつく」ブロックを減らす
  // ────────────────────────────────────────────────
  generate(numSplits, minSide = 5) {
    this._nid = 0;
    const root = new RectNode(this._nid++, 0, 0, this.W, this.H, null);
    let leaves = [root];

    // まず多めに分割する
    const targetSplits = numSplits + 4;
    for (let i = 0; i < targetSplits; i++) {
      const splittable = leaves.filter(l =>
        l.w >= minSide * 2 || l.h >= minSide * 2
      );
      if (!splittable.length) break;

      // 大きい部屋を優先、ただし多様性のため上位3件からランダムに選択
      splittable.sort((a, b) => b.area - a.area);
      const node = splittable[Math.floor(Math.random() * Math.min(3, splittable.length))];
      const canV = node.w >= minSide * 2;
      const canH = node.h >= minSide * 2;

      // 親の分割方向の逆を強く優先（垂直交互でグリッドを防ぐ）
      let doV;
      if (canV && canH) {
        if (node.parentSplit === 'V')      doV = Math.random() < 0.2;
        else if (node.parentSplit === 'H') doV = Math.random() < 0.8;
        else                               doV = Math.random() < 0.5;
      } else {
        doV = canV;
      }

      node.isLeaf = false;
      node.split  = doV ? 'V' : 'H';

      if (doV) {
        const lo = minSide, hi = node.w - minSide;
        const p  = lo + Math.floor(Math.random() * (hi - lo + 1));
        node.children = [
          new RectNode(this._nid++, node.x,     node.y, p,          node.h, 'V'),
          new RectNode(this._nid++, node.x + p, node.y, node.w - p, node.h, 'V'),
        ];
      } else {
        const lo = minSide, hi = node.h - minSide;
        const p  = lo + Math.floor(Math.random() * (hi - lo + 1));
        node.children = [
          new RectNode(this._nid++, node.x, node.y,     node.w, p,          'H'),
          new RectNode(this._nid++, node.x, node.y + p, node.w, node.h - p, 'H'),
        ];
      }

      leaves = leaves.filter(l => l !== node).concat(node.children);
    }

    // ② 結合処理: 兄弟が両方葉であるノードをランダムに結合し、いびつな形（途切れ途切れ）を作る
    let currentLeaves = this.leaves(root).length;
    const targetLeaves = numSplits + 1;
    
    while (currentLeaves > targetLeaves) {
      const nodes = this.allNodes(root);
      const pairs = nodes.filter(n => n !== root && !n.isLeaf && n.children[0].isLeaf && n.children[1].isLeaf);
      if (pairs.length === 0) break;
      
      // ランダムに1つ選んで結合
      const p = pairs[Math.floor(Math.random() * pairs.length)];
      p.isLeaf = true;
      p.children = [];
      currentLeaves--;
    }

    return root;
  }

  allNodes(root) {
    const r = [];
    const v = n => { r.push(n); n.children.forEach(v); };
    v(root);
    return r;
  }

  leaves(root) {
    return this.allNodes(root).filter(n => n.isLeaf);
  }

  // ────────────────────────────────────────────────
  //  ② グリッド検出: 全幅/全高に渡る切れ目の数を数える
  //     端から端まで一直線に連なる境界線が多い = グリッド状
  // ────────────────────────────────────────────────
  countFullLines(root) {
    const ns = this.allNodes(root);
    const hCuts = []; // { y, x1, x2 }
    const vCuts = []; // { x, y1, y2 }

    for (const n of ns) {
      if (!n.isLeaf) {
        const [c0] = n.children;
        if (n.split === 'H') hCuts.push({ y: c0.y + c0.h, x1: n.x, x2: n.x + n.w });
        else                 vCuts.push({ x: c0.x + c0.w, y1: n.y, y2: n.y + n.h });
      }
    }

    const countFull = (cuts, total, coord, s1, s2) => {
      const byCoord = new Map();
      for (const c of cuts) {
        if (!byCoord.has(c[coord])) byCoord.set(c[coord], []);
        byCoord.get(c[coord]).push(c);
      }
      let count = 0;
      for (const segs of byCoord.values()) {
        segs.sort((a, b) => a[s1] - b[s1]);
        let cov = 0;
        for (const s of segs) if (s[s1] <= cov) cov = Math.max(cov, s[s2]);
        if (cov >= total) count++;
      }
      return count;
    };

    return countFull(hCuts, root.w, 'y', 'x1', 'x2')
         + countFull(vCuts, root.h, 'x', 'y1', 'y2');
  }

  // ────────────────────────────────────────────────
  //  ソルバー（面積=縦×横、親面積=子の和、共通辺の伝播）
  // ────────────────────────────────────────────────
  solve(root, known) {
    const s  = { ...known };
    const ns = this.allNodes(root);
    let changed = true;

    while (changed) {
      changed = false;
      for (const n of ns) {
        const W = `w_${n.id}`, H = `h_${n.id}`, A = `a_${n.id}`;

        // a = w × h
        if (s[W] !== undefined && s[H] !== undefined && s[A] === undefined)
          { s[A] = s[W] * s[H]; changed = true; }
        if (s[A] !== undefined && s[W] !== undefined && s[H] === undefined && s[A] % s[W] === 0)
          { s[H] = s[A] / s[W]; changed = true; }
        if (s[A] !== undefined && s[H] !== undefined && s[W] === undefined && s[A] % s[H] === 0)
          { s[W] = s[A] / s[H]; changed = true; }

        if (!n.isLeaf) {
          const [c0, c1] = n.children;
          const [W0,H0,A0] = [`w_${c0.id}`,`h_${c0.id}`,`a_${c0.id}`];
          const [W1,H1,A1] = [`w_${c1.id}`,`h_${c1.id}`,`a_${c1.id}`];

          // ★ 親面積 = 子面積の和（最重要ルール）
          if (s[A0] !== undefined && s[A1] !== undefined && s[A] === undefined)
            { s[A] = s[A0] + s[A1]; changed = true; }
          if (s[A] !== undefined && s[A0] !== undefined && s[A1] === undefined)
            { s[A1] = s[A] - s[A0]; changed = true; }
          if (s[A] !== undefined && s[A1] !== undefined && s[A0] === undefined)
            { s[A0] = s[A] - s[A1]; changed = true; }

          if (n.split === 'V') {
            // 高さ共通、幅の和
            const src = [H,H0,H1].find(k => s[k] !== undefined);
            if (src) for (const k of [H,H0,H1]) if (s[k] === undefined) { s[k] = s[src]; changed = true; }
            if (s[W0]!==undefined && s[W1]!==undefined && s[W]===undefined) { s[W]=s[W0]+s[W1]; changed=true; }
            if (s[W]!==undefined  && s[W0]!==undefined && s[W1]===undefined){ s[W1]=s[W]-s[W0]; changed=true; }
            if (s[W]!==undefined  && s[W1]!==undefined && s[W0]===undefined){ s[W0]=s[W]-s[W1]; changed=true; }
          } else {
            // 幅共通、高さの和
            const src = [W,W0,W1].find(k => s[k] !== undefined);
            if (src) for (const k of [W,W0,W1]) if (s[k] === undefined) { s[k] = s[src]; changed = true; }
            if (s[H0]!==undefined && s[H1]!==undefined && s[H]===undefined) { s[H]=s[H0]+s[H1]; changed=true; }
            if (s[H]!==undefined  && s[H0]!==undefined && s[H1]===undefined){ s[H1]=s[H]-s[H0]; changed=true; }
            if (s[H]!==undefined  && s[H1]!==undefined && s[H0]===undefined){ s[H0]=s[H]-s[H1]; changed=true; }
          }
        }
      }
    }
    return s;
  }

  // ────────────────────────────────────────────────
  //  ソルバーの「深さ」を計測ーターゲットが何イテレーション目に決まるか
  //  少ないほど面白い（中間手順が多い）問題を優先する
  // ────────────────────────────────────────────────
  solveDepth(root, known, targetKey) {
    const s  = { ...known };
    const ns = this.allNodes(root);
    let depth = 0;

    // ターゲットが小さいイテレーションで解けるほど「遠い」とみなす
    // 実際には: 最初にターゲットが決まるまでのループ回数
    let changed = true;
    while (changed) {
      changed = false;
      depth++;
      for (const n of ns) {
        const W = `w_${n.id}`, H = `h_${n.id}`, A = `a_${n.id}`;
        if (s[W]!==undefined && s[H]!==undefined && s[A]===undefined) { s[A]=s[W]*s[H]; changed=true; }
        if (s[A]!==undefined && s[W]!==undefined && s[H]===undefined && s[A]%s[W]===0) { s[H]=s[A]/s[W]; changed=true; }
        if (s[A]!==undefined && s[H]!==undefined && s[W]===undefined && s[A]%s[H]===0) { s[W]=s[A]/s[H]; changed=true; }
        if (!n.isLeaf) {
          const [c0,c1] = n.children;
          const [W0,H0,A0] = [`w_${c0.id}`,`h_${c0.id}`,`a_${c0.id}`];
          const [W1,H1,A1] = [`w_${c1.id}`,`h_${c1.id}`,`a_${c1.id}`];
          if (s[A0]!==undefined && s[A1]!==undefined && s[A]===undefined) { s[A]=s[A0]+s[A1]; changed=true; }
          if (s[A]!==undefined && s[A0]!==undefined && s[A1]===undefined) { s[A1]=s[A]-s[A0]; changed=true; }
          if (s[A]!==undefined && s[A1]!==undefined && s[A0]===undefined) { s[A0]=s[A]-s[A1]; changed=true; }
          if (n.split === 'V') {
            const src = [H,H0,H1].find(k=>s[k]!==undefined);
            if (src) for (const k of [H,H0,H1]) if (s[k]===undefined) { s[k]=s[src]; changed=true; }
            if (s[W0]!==undefined&&s[W1]!==undefined&&s[W]===undefined){s[W]=s[W0]+s[W1];changed=true;}
            if (s[W]!==undefined&&s[W0]!==undefined&&s[W1]===undefined){s[W1]=s[W]-s[W0];changed=true;}
            if (s[W]!==undefined&&s[W1]!==undefined&&s[W0]===undefined){s[W0]=s[W]-s[W1];changed=true;}
          } else {
            const src = [W,W0,W1].find(k=>s[k]!==undefined);
            if (src) for (const k of [W,W0,W1]) if (s[k]===undefined) { s[k]=s[src]; changed=true; }
            if (s[H0]!==undefined&&s[H1]!==undefined&&s[H]===undefined){s[H]=s[H0]+s[H1];changed=true;}
            if (s[H]!==undefined&&s[H0]!==undefined&&s[H1]===undefined){s[H1]=s[H]-s[H0];changed=true;}
            if (s[H]!==undefined&&s[H1]!==undefined&&s[H0]===undefined){s[H0]=s[H]-s[H1];changed=true;}
          }
        }
        // ターゲットが決まったイテレーション番号を返す
        if (s[targetKey] !== undefined) return depth;
      }
    }
    return depth; // 未解決の場合は最大深度
  }

  // ────────────────────────────────────────────────
  //  ① パズル生成: 面白いターゲットを選ぶ
  //     「面積の引き算だけで解ける」問題を避ける
  //     「幾何的推論が必要な」問題を優先する
  // ────────────────────────────────────────────────
  makePuzzle(numSplits = 6) {
    // ────────────────────────────────────────────────────────
    // 「常に最大距離」戦略:
    //   多数のレイアウトを試し、全候補の中から depth が最大のものを返す
    //   early-return をしないことで真のベストを探す
    // ────────────────────────────────────────────────────────
    let globalBest = null;
    let globalBestScore = -1;

    const LAYOUT_TRIES  = 80;   // レイアウトの試行数
    const TARGET_TRIES  = ls => Math.min(ls.length, 8);  // ターゲット候補数
    const HINT_TRIALS   = 6;    // 最小化試行数

    for (let attempt = 0; attempt < LAYOUT_TRIES; attempt++) {
      const root = this.generate(numSplits);

      const maxFull = Math.max(1, Math.ceil(numSplits / 3));
      if (this.countFullLines(root) > maxFull) continue;

      const ls = this.leaves(root);
      if (ls.length < 3) continue;

      // 全リーフをターゲット候補として評価
      const shuffled = [...ls].sort(() => Math.random() - 0.5);

      for (const target of shuffled.slice(0, TARGET_TRIES(ls))) {
        const targetKey = `a_${target.id}`;

        // 候補ヒントの構築
        const seen  = new Set();
        const cands = [];
        const push  = (k, v) => { if (!seen.has(k)) { seen.add(k); cands.push({ key: k, val: v }); } };

        push(`w_${root.id}`, root.w);
        push(`h_${root.id}`, root.h);
        for (const l of ls) if (l !== target) push(`a_${l.id}`, l.area);
        for (const l of ls) {
          if (l.y === 0 || l.y + l.h === root.h) push(`w_${l.id}`, l.w);
          if (l.x === 0 || l.x + l.w === root.w) push(`h_${l.id}`, l.h);
        }

        const allKnown = Object.fromEntries(cands.map(c => [c.key, c.val]));
        if (this.solve(root, allKnown)[targetKey] === undefined) continue;

        // ヒントの最小化
        let bestHints = [...cands];
        for (let trial = 0; trial < HINT_TRIALS; trial++) {
          let cur = [...cands].sort(() => Math.random() - 0.5);
          for (let i = cur.length - 1; i >= 0; i--) {
            const { key } = cur[i];
            if (key === `w_${root.id}` || key === `h_${root.id}`) continue;
            const ts = cur.filter((_, j) => j !== i);
            const kn = Object.fromEntries(ts.map(c => [c.key, c.val]));
            if (this.solve(root, kn)[targetKey] !== undefined) cur = ts;
          }
          if (cur.length < bestHints.length) bestHints = cur;
        }

        const hintsMap = Object.fromEntries(bestHints.map(c => [c.key, c.val]));
        if (this.solve(root, hintsMap)[targetKey] === undefined) continue;

        // depth を測定（推論連鎖の長さ）
        const depth = this.solveDepth(root, hintsMap, targetKey);

        // 補助スコア（同 depth の場合の優先度）
        const totalNonTarget  = ls.length - 1;
        const givenAreas      = ls.filter(l => l !== target && hintsMap[`a_${l.id}`] !== undefined).length;
        const missingAreas    = totalNonTarget - givenAreas;
        const borderHintCount = bestHints.filter(c => {
          const m = c.key.match(/^([wh])_(\d+)$/);
          return m && parseInt(m[2]) !== root.id;
        }).length;

        // depth を最優先、同点なら欠損面積・辺ヒントで決定
        const score = depth * 1000 + missingAreas * 15 + borderHintCount * 8;

        if (score > globalBestScore) {
          globalBestScore = score;
          globalBest = { root, hints: bestHints, hintsMap, target, depth };
        }
      }
    }

    return globalBest; // depth が最大の問題を返す（見つからなければ null）
  }
}


// ============================================================
//  描画
//  showAnswer=true のとき:
//    黒  = 与えられた情報
//    橙  = 途中の計算で求められた値
//    緑  = 答え（?の値）
// ============================================================
function drawPuzzle({ root, hintsMap, target }, canvas, showAnswer = false) {
  const engine = new PuzzleEngine();
  const ctx    = canvas.getContext('2d');
  const DPR    = window.devicePixelRatio || 1;
  const cssW = 760, cssH = 760;

  canvas.width        = cssW * DPR;
  canvas.height       = cssH * DPR;
  canvas.style.width  = cssW + 'px';
  canvas.style.height = cssH + 'px';
  ctx.scale(DPR, DPR);

  const PAD    = 80;
  const boardW = cssW - PAD * 2;
  const boardH = cssH - PAD * 2;
  const sc     = Math.min(boardW / root.w, boardH / root.h);
  const ox     = PAD + (boardW - root.w * sc) / 2;
  const oy     = PAD + (boardH - root.h * sc) / 2;

  const px = x => ox + x * sc;
  const py = y => oy + y * sc;

  ctx.clearRect(0, 0, cssW, cssH);

  const nodes = engine.allNodes(root);
  const ls    = nodes.filter(n => n.isLeaf);

  // ③ 答えモード: 完全なソルブを実行して導出値を取得
  const fullState = showAnswer ? engine.solve(root, hintsMap) : null;

  // ---- セルの背景 ----
  for (const l of ls) {
    if (l === target) {
      ctx.fillStyle = showAnswer ? '#f0fdf4' : '#fdf4ff';
    } else if (showAnswer && fullState[`a_${l.id}`] !== undefined && hintsMap[`a_${l.id}`] === undefined) {
      ctx.fillStyle = '#fff7ed'; // 導出値セルは薄いオレンジ背景
    } else {
      ctx.fillStyle = '#f8fafc';
    }
    ctx.fillRect(px(l.x), py(l.y), l.w * sc, l.h * sc);
  }

  // ---- 仕切り線 ----
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth   = 3.5;
  ctx.strokeRect(px(0), py(0), root.w * sc, root.h * sc);
  ctx.lineWidth = 2.5;
  for (const n of nodes) {
    if (n.isLeaf) continue;
    const [c0] = n.children;
    ctx.beginPath();
    if (n.split === 'V') {
      ctx.moveTo(px(c0.x + c0.w), py(n.y));
      ctx.lineTo(px(c0.x + c0.w), py(n.y + n.h));
    } else {
      ctx.moveTo(px(n.x),       py(c0.y + c0.h));
      ctx.lineTo(px(n.x + n.w), py(c0.y + c0.h));
    }
    ctx.stroke();
  }

  // ---- 色の定義 ----
  const C_GIVEN   = '#1e293b'; // 与えられた値（黒）
  const C_DERIVED = '#ea580c'; // 途中で求めた値（橙）
  const C_ANSWER  = '#16a34a'; // 答え（緑）

  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

  // ---- セル内の面積ラベル ----
  for (const l of ls) {
    const cx  = px(l.x) + (l.w * sc) / 2;
    const cy  = py(l.y) + (l.h * sc) / 2;
    const dim = Math.min(l.w, l.h) * sc;

    if (l === target) {
      if (!showAnswer) {
        // ? 表示
        const fs = Math.max(32, Math.min(60, dim * 0.48));
        ctx.font = `bold ${fs}px 'Outfit', sans-serif`;
        ctx.fillStyle = '#9333ea';
        ctx.fillText('?', cx, cy);
      } else {
        // ③ 答えを緑で表示
        const ans = fullState[`a_${l.id}`];
        const fs  = Math.max(28, Math.min(56, dim * 0.42));
        ctx.font      = `bold ${fs}px 'Outfit', sans-serif`;
        ctx.fillStyle = C_ANSWER;
        ctx.fillText(String(ans), cx, cy);
      }
    } else {
      const aKey = `a_${l.id}`;
      if (hintsMap[aKey] !== undefined) {
        // 与えられたヒント（黒）
        const fs = Math.max(18, Math.min(44, dim * 0.33));
        ctx.font      = `600 ${fs}px 'Outfit', sans-serif`;
        ctx.fillStyle = C_GIVEN;
        ctx.fillText(String(hintsMap[aKey]), cx, cy);
      } else if (showAnswer && fullState[aKey] !== undefined) {
        // ③ 途中計算で求めた面積（橙）
        const fs = Math.max(18, Math.min(44, dim * 0.33));
        ctx.font      = `600 ${fs}px 'Outfit', sans-serif`;
        ctx.fillStyle = C_DERIVED;
        ctx.fillText(String(fullState[aKey]), cx, cy);
      }
    }
  }

  // ---- 寸法注釈の描画関数 ----
  const TICK    = 7;
  const DIM_OFF = 40;   // 外枠からの距離
  const SUB_OFF = 20;   // 全体注釈と個別注釈の間隔

  function drawDim(x1, y1, x2, y2, label, side, color) {
    ctx.save();
    const isH = side === 'top' || side === 'bottom';
    ctx.strokeStyle = color === C_GIVEN ? '#475569' : color;
    ctx.lineWidth   = color === C_DERIVED ? 2.2 : 1.8;
    ctx.fillStyle   = color;

    ctx.beginPath();
    ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
    if (isH) {
      ctx.moveTo(x1, y1 - TICK); ctx.lineTo(x1, y1 + TICK);
      ctx.moveTo(x2, y2 - TICK); ctx.lineTo(x2, y2 + TICK);
    } else {
      ctx.moveTo(x1 - TICK, y1); ctx.lineTo(x1 + TICK, y1);
      ctx.moveTo(x2 - TICK, y2); ctx.lineTo(x2 + TICK, y2);
    }
    ctx.stroke();

    ctx.font         = `${color === C_GIVEN ? '600' : 'bold'} 17px 'Outfit', sans-serif`;
    ctx.textBaseline = 'middle';
    if (isH) {
      ctx.textAlign    = 'center';
      ctx.textBaseline = side === 'top' ? 'bottom' : 'top';
      const ly = side === 'top' ? y1 - TICK - 2 : y1 + TICK + 2;
      ctx.fillText(String(label), (x1 + x2) / 2, ly);
    } else {
      ctx.textAlign = side === 'left' ? 'right' : 'left';
      const lx = side === 'left' ? x1 - TICK - 4 : x1 + TICK + 4;
      ctx.fillText(String(label), lx, (y1 + y2) / 2);
    }
    ctx.restore();
  }

  // ---- 全体の幅・高さ・面積注釈 ----
  const topY  = py(0) - DIM_OFF;
  const leftX = px(0) - DIM_OFF;
  const hasWRoot = hintsMap[`w_${root.id}`] !== undefined;
  const hasHRoot = hintsMap[`h_${root.id}`] !== undefined;
  const hasARoot = hintsMap[`a_${root.id}`] !== undefined;
  const derivedARoot = showAnswer ? fullState?.[`a_${root.id}`] : undefined;

  if (hasWRoot) drawDim(px(0), topY, px(root.w), topY, hintsMap[`w_${root.id}`], 'top', C_GIVEN);
  if (hasHRoot) drawDim(leftX, py(0), leftX, py(root.h), hintsMap[`h_${root.id}`], 'left', C_GIVEN);

  // ① 全体の面積の表示（キャンバスの上部に表示）
  if (hasARoot) {
    ctx.fillStyle = C_GIVEN;
    ctx.font = `600 20px 'Outfit', 'Noto Sans JP', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`全体の面積: ${hintsMap['a_'+root.id]}`, px(root.w / 2), py(0) - DIM_OFF - 30);
  } else if (showAnswer && derivedARoot !== undefined) {
    ctx.fillStyle = C_DERIVED;
    ctx.font = `bold 20px 'Outfit', 'Noto Sans JP', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`全体の面積: ${derivedARoot}`, px(root.w / 2), py(0) - DIM_OFF - 30);
  }

  // ---- 個別セグメント寸法の描画 ----
  // リーフが辺に接している場合、その幅/高さを表示
  // 答えモードでは導出値も橙色で追加表示
  function processLeafDim(leaf, side) {
    const isH  = side === 'top' || side === 'bottom';
    const key  = isH ? `w_${leaf.id}` : `h_${leaf.id}`;
    const rKey = isH ? `w_${root.id}` : `h_${root.id}`;
    if (key === rKey) return; // 全体と同一はスキップ

    const givenVal   = hintsMap[key];
    const derivedVal = showAnswer ? fullState?.[key] : undefined;
    const hasTotal   = isH ? hasWRoot : hasHRoot;

    if (givenVal !== undefined) {
      // 与えられたヒント（黒）
      if (side === 'top') {
        const sy = hasTotal ? topY + SUB_OFF : topY;
        drawDim(px(leaf.x), sy, px(leaf.x + leaf.w), sy, givenVal, 'top', C_GIVEN);
      } else if (side === 'bottom') {
        const sy = py(root.h) + DIM_OFF;
        drawDim(px(leaf.x), sy, px(leaf.x + leaf.w), sy, givenVal, 'bottom', C_GIVEN);
      } else if (side === 'left') {
        const sx = hasTotal ? leftX + SUB_OFF : leftX;
        drawDim(sx, py(leaf.y), sx, py(leaf.y + leaf.h), givenVal, 'left', C_GIVEN);
      } else {
        const sx = px(root.w) + DIM_OFF;
        drawDim(sx, py(leaf.y), sx, py(leaf.y + leaf.h), givenVal, 'right', C_GIVEN);
      }
    } else if (showAnswer && derivedVal !== undefined) {
      // ③ 途中計算で求めた寸法（橙）
      if (side === 'top') {
        const sy = hasTotal ? topY + SUB_OFF : topY;
        drawDim(px(leaf.x), sy, px(leaf.x + leaf.w), sy, derivedVal, 'top', C_DERIVED);
      } else if (side === 'bottom') {
        const sy = py(root.h) + DIM_OFF;
        drawDim(px(leaf.x), sy, px(leaf.x + leaf.w), sy, derivedVal, 'bottom', C_DERIVED);
      } else if (side === 'left') {
        const sx = hasTotal ? leftX + SUB_OFF : leftX;
        drawDim(sx, py(leaf.y), sx, py(leaf.y + leaf.h), derivedVal, 'left', C_DERIVED);
      } else {
        const sx = px(root.w) + DIM_OFF;
        drawDim(sx, py(leaf.y), sx, py(leaf.y + leaf.h), derivedVal, 'right', C_DERIVED);
      }
    }
  }

  const topLeaves    = ls.filter(l => l.y === 0).sort((a, b) => a.x - b.x);
  const bottomLeaves = ls.filter(l => l.y + l.h === root.h && l.y !== 0).sort((a, b) => a.x - b.x);
  const leftLeaves   = ls.filter(l => l.x === 0).sort((a, b) => a.y - b.y);
  const rightLeaves  = ls.filter(l => l.x + l.w === root.w && l.x !== 0).sort((a, b) => a.y - b.y);

  for (const l of topLeaves)    processLeafDim(l, 'top');
  for (const l of bottomLeaves) processLeafDim(l, 'bottom');
  for (const l of leftLeaves)   processLeafDim(l, 'left');
  for (const l of rightLeaves)  processLeafDim(l, 'right');

  // ③ 答えモードのときは凡例を追加
  if (showAnswer) {
    const legendX = px(0);
    const legendY = py(root.h) + 52;
    ctx.save();
    ctx.font         = '500 14px "Outfit", "Noto Sans JP", sans-serif';
    ctx.textBaseline = 'middle';
    const items = [
      { color: C_GIVEN,   label: '与えられた情報' },
      { color: C_DERIVED, label: '途中で求めた値' },
      { color: C_ANSWER,  label: '答え' },
    ];
    let lx = legendX;
    for (const it of items) {
      ctx.fillStyle = it.color;
      ctx.fillRect(lx, legendY - 8, 14, 14);
      ctx.fillText(it.label, lx + 18, legendY);
      lx += ctx.measureText(it.label).width + 38;
    }
    ctx.restore();
  }
}

// ============================================================
//  メイン
// ============================================================
let _engine  = null;
let _puzzle  = null;
let _showAns = false;

function renderPuzzle() {
  if (!_puzzle) return;
  const canvas = document.getElementById('puzzleCanvas');
  drawPuzzle(_puzzle, canvas, _showAns);
}

function setLoading(on) {
  document.getElementById('loading-overlay').style.display = on ? 'flex' : 'none';
  document.getElementById('btn-generate').disabled = on;
  document.getElementById('btn-answer').disabled   = on;
}

function generateNew() {
  if (!_engine) _engine = new PuzzleEngine(40, 40);
  const level  = document.getElementById('level').value;
  const splits = { easy: 4, medium: 6, hard: 9 }[level] || 6;

  _puzzle  = null;
  _showAns = false;
  document.getElementById('btn-answer').textContent = '答えを見る';

  // ① スピナーを表示（次フレームで重い計算を始める）
  setLoading(true);

  setTimeout(() => {
    // ② メインスレッドがスピナーを描画した後に計算開始
    _puzzle = _engine.makePuzzle(splits);

    setLoading(false);

    if (_puzzle) {
      renderPuzzle();
      const ans          = _engine.solve(_puzzle.root, _puzzle.hintsMap)[`a_${_puzzle.target.id}`];
      const missingAreas = _engine.leaves(_puzzle.root)
        .filter(l => l !== _puzzle.target && _puzzle.hintsMap[`a_${l.id}`] === undefined).length;
      console.log(`Answer: ${ans} | Depth: ${_puzzle.depth} | MissingAreas: ${missingAreas} | Hints: ${_puzzle.hints.length}`,
                  _puzzle.hintsMap);
    } else {
      alert('生成できませんでした。もう一度お試しください。');
    }
  }, 30); // 30ms あればブラウザが再描画する余裕ができる
}


window.addEventListener('load', () => {
  _engine = new PuzzleEngine(40, 40);
  generateNew();

  document.getElementById('btn-generate').addEventListener('click', generateNew);

  document.getElementById('btn-answer').addEventListener('click', () => {
    _showAns = !_showAns;
    document.getElementById('btn-answer').textContent = _showAns ? '答えを隠す' : '答えを見る';
    renderPuzzle();
  });

  document.getElementById('level').addEventListener('change', generateNew);
});
