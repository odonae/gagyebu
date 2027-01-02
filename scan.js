// 사진으로 입력: 휴대폰 안에서 글자를 읽는다. 사진은 어디에도 보내거나 저장하지 않는다.
{
  const $ = (i) => document.getElementById(i), won = (n) => n.toLocaleString('ko-KR') + '원';
  const row = document.createElement('div');
  row.innerHTML = '<button type="button" id="scan"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.500"/></svg><span>사진으로 입력</span></button><input id="photo" type="file" accept="image/*" multiple hidden><div id="scanning" hidden><p role="status"></p><i><i></i></i><button type="button">그만두기</button></div><p id="scanmsg" role="status" hidden></p>';
  ($('mic') || $('say')).after(row);
  const box = $('scanning'), msg = $('scanmsg'), bar = box.querySelector('i i');
  const say = (s) => { msg.textContent = s; msg.hidden = !s; };
  let label = '';
  const step = (s, f) => { box.firstChild.textContent = label + s; bar.style.width = Math.round(f * 100) + '%'; };

  const script = (src) => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { s.remove(); no(Object.assign(Error('load'), { code: 'load' })); }; document.head.append(s); });
  // wasm SIMD를 쓸 수 있는지
  const simd = () => WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));

  // 사진을 글자 인식에 맞게: 크기 맞춤, 흑백, 고르지 않은 조명 보정, 어두운 화면 뒤집기
  async function prep(blob) {
    const img = new Image(), url = URL.createObjectURL(blob);
    try { img.src = url; await img.decode(); } finally { URL.revokeObjectURL(url); }
    const w0 = img.naturalWidth, h0 = img.naturalHeight;
    let k = w0 < 1000 ? Math.min(3, 1400 / w0) : Math.min(1, 1800 / w0);
    k = Math.min(k, Math.sqrt(7e6 / (w0 * h0)));
    const w = Math.round(w0 * k), h = Math.round(h0 * k), cv = (a, b) => Object.assign(document.createElement('canvas'), { width: a, height: b });
    const c = cv(w, h), g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h), p = d.data, n = w * h, y = new Uint8ClampedArray(n);
    let sum = 0;
    for (let i = 0; i < n; i++) { y[i] = p[i * 4] * .3 + p[i * 4 + 1] * .59 + p[i * 4 + 2] * .11; sum += y[i]; }
    if (sum / n < 90) for (let i = 0; i < n; i++) y[i] = 255 - y[i];
    // 칸마다 밝은 쪽 값(종이 색)을 구해 그 값으로 나눈다
    const s = Math.max(16, Math.round(w / 40)), gw = Math.ceil(w / s), gh = Math.ceil(h / s), bg = new Float32Array(gw * gh);
    for (let b = 0; b < gh; b++) for (let a = 0; a < gw; a++) {
      const hist = new Uint32Array(256); let m = 0;
      for (let j = b * s; j < Math.min(h, b * s + s); j += 2) for (let i = a * s; i < Math.min(w, a * s + s); i += 2) { hist[y[j * w + i]]++; m++; }
      let v = 255, q = m * .15; while (v > 0 && (q -= hist[v]) > 0) v--; bg[b * gw + a] = Math.max(40, v);
    }
    const at = (a, b) => bg[Math.min(gh - 1, Math.max(0, b)) * gw + Math.min(gw - 1, Math.max(0, a))];
    for (let j = 0; j < h; j++) { const fy = (j + .5) / s - .5, b = Math.floor(fy), ty = fy - b;
      for (let i = 0; i < w; i++) { const fx = (i + .5) / s - .5, a = Math.floor(fx), tx = fx - a;
        const l = (at(a, b) * (1 - tx) + at(a + 1, b) * tx) * (1 - ty) + (at(a, b + 1) * (1 - tx) + at(a + 1, b + 1) * tx) * ty;
        const o = (j * w + i) * 4, v = Math.max(0, Math.min(255, (y[j * w + i] / l - .35) / .55 * 255)); p[o] = p[o + 1] = p[o + 2] = v; } }
    g.putImageData(d, 0, 0);
    return c;
  }
  // 화면 위에 뜬 밝은 창이 있으면 그 부분만 남긴다. 뒤에 어둡게 비친 글자가 섞이지 않게 한다
  async function cropCard(blob) {
    const img = new Image(), url = URL.createObjectURL(blob);
    try { img.src = url; await img.decode(); } finally { URL.revokeObjectURL(url); }
    const W = img.naturalWidth, H = img.naturalHeight, k = Math.min(1, 300 / W), w = Math.round(W * k), h = Math.round(H * k), c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, w, h); const p = g.getImageData(0, 0, w, h).data, lit = (x, y) => { const o = (y * w + x) * 4; return Math.min(p[o], p[o + 1], p[o + 2]) > 240; };
    const col = [], rows = []; for (let x = 0; x < w; x++) { let n = 0; for (let y = 0; y < h; y++) n += lit(x, y); col.push(n / h); }
    const x0 = col.findIndex((v) => v > .3), x1 = w - 1 - [...col].reverse().findIndex((v) => v > .3); if (x0 < 0 || x1 - x0 < w * .4 || (x0 < w * .04 && x1 > w * .96)) return blob;
    for (let y = 0; y < h; y++) { let n = 0; for (let x = x0; x <= x1; x++) n += lit(x, y); rows.push(n / (x1 - x0 + 1)); }
    const y0 = rows.findIndex((v) => v > .5), y1 = h - 1 - [...rows].reverse().findIndex((v) => v > .5); if (y0 < 0 || y1 - y0 < h * .15) return blob;
    const sx = Math.round((x0 + 1) / k), sy = Math.round(y0 / k), sw = Math.round((x1 - x0 - 1) / k), sh = Math.round((y1 - y0 + 1) / k), o = Object.assign(document.createElement('canvas'), { width: sw, height: sh });
    o.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh); return new Promise((ok) => o.toBlob((b) => ok(b || blob)));
  }
  let job = 0, worker = null;
  const stop = () => { worker?.terminate().catch(() => {}); worker = null; };
  async function reader(logger) {
    if (!window.Tesseract) await script('ocr-main.js');
    const base = new URL('./', location.href).href;
    return Tesseract.createWorker(['kor', 'eng'], 1, {
      workerPath: base + 'ocr-worker.js', corePath: base + (simd() ? 'ocr-core-simd.js' : 'ocr-core.js'), langPath: base.replace(/\/$/, ''),
      workerBlobURL: false, cacheMethod: 'none', errorHandler: () => {}, logger,
    });
  }
  async function read(blob, mine) {
    step('사진을 준비하는 중', .02);
    const pic = await prep(blob);
    if (mine !== job) return null;
    step('글자 읽는 기능을 준비하는 중. 처음에는 약 9MB를 내려받습니다', .08);
    const made = await reader((m) => { if (mine === job && m.status === 'recognizing text') step('글자를 읽는 중', .3 + m.progress * .7); });
    if (mine !== job) { made.terminate(); return null; }
    worker = made; step('글자를 읽는 중', .3);
    await made.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
    const text = (await made.recognize(pic)).data.text, got = parseRows(text, new Date());
    if (!got.rows.length && !smsRows(text, new Date()) || mine !== job) return { text, got };
    // 여러 건이면 한글만 읽는 설정과 다른 크기로 한 번 더 읽어 맞춰 본다. 목록 화면은 이쪽이 더 정확하다
    step('금액을 한 번 더 확인하는 중', .9);
    await made.reinitialize('kor', 1);
    await made.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
    const sized = (k) => { const c = document.createElement('canvas'); c.width = Math.round(pic.width * k); c.height = Math.round(pic.height * k); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(pic, 0, 0, c.width, c.height); return c; };
    const small = sized(.75), two = (await made.recognize(small, {}, { text: true, blocks: true })).data, text2 = two.text, again = parseRows(text2, new Date());
    const pair = (got.sms || again.sms || !got.rows.length) && smsPair(text, text2, new Date());
    if (pair && mine === job) {
      // 카드 문자의 짧은 가게 이름은 두 줄로 잘못 나뉘기 쉬워, 그 줄만 잘라 한 줄로 다시 읽는다
      const spots = nameSpots((two.blocks || []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines)).map((l) => ({ text: l.text.trim(), bbox: l.bbox })), new Date());
      if (spots.length) await made.setParameters({ tessedit_pageseg_mode: '7' });
      for (const { date, amount, box: a } of spots) {
        const r = pair.find((x) => !x.named && x.amount === amount && x.date && date && +x.date === +date); if (!r || mine !== job) continue;
        const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = a.width + 40; c.height = a.height + 40; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(small, a.left, a.top, a.width, a.height, 20, 20, a.width, a.height);
        const name = nameOf((await made.recognize(c)).data.text); if (/[가-힣]{2}|[A-Za-z]{3}/.test(name)) { r.memo = name.slice(0, 40); r.named = true; }
      }
    }
    if (pair?.length >= 2) return { text, got: { kind: 'list', sms: true, auto: true, rows: pair, totals: [] } };
    if (!got.rows.length) return { text, got, one: pair?.[0] };
    if (!!again.days !== !!got.days && again.kind === 'list') { got.days = false; Object.assign(got, again); got.rows = crossCheck(got.rows, []); }
    else if (again.days) { got.rows = crossCheck(again.rows, got.rows); got.totals = [...again.totals, ...got.totals]; }
    else if (again.kind === got.kind) { got.rows = crossCheck(again.rows, got.rows); got.totals = again.totals?.length ? again.totals : got.totals; } else got.rows = crossCheck(got.rows, []);
    return { text, got };
  }

  // 사진 내용에 말로 보태기. 말에 나온 것만 바꾸고, 무엇이 바뀌었는지 보여 준다.
  let pending = null;
  function noteBox() {
    const el = document.createElement('div'), F = window.gagyebuForm, PAY = Gagyebu.PAY, T = { spend: '지출', save: '저축', income: '수입' };
    el.className = 'say2';
    el.innerHTML = '<p>사진에 없는 내용은 말로 보태세요.</p><div class="in2"><input id="note2" autocomplete="off" aria-label="사진 내용에 보탤 말" placeholder="예: 친구랑 저녁, 현금으로"><button type="button">반영</button></div><div class="got" role="status" hidden></div>';
    const [, line, got] = el.children, [input, go] = line.children;
    const apply = () => {
      const text = input.value.trim(); if (!text) return false;
      const was = F.get(), n = Gagyebu.parseNote(text, was.t, new Date()), o = { ...was }, done = [];
      if (n.type && n.type !== was.t) { o.t = n.type; o.p = ''; o.g = ''; o.c = n.cat || Gagyebu.catOf(n.type, was.m); done.push(T[n.type] + '로 바꿈'); }
      if (n.amount) o.a = n.amount;
      if (n.share && o.a) o.a = Math.round(o.a / n.share);
      if (o.a !== was.a) done.push(`금액 ${won(o.a)}${n.share ? ` (${n.share}명으로 나눔)` : ''}`);
      if (n.date && n.date !== was.d) { o.d = n.date; const [, m, d] = n.date.split('-'); done.push(`날짜 ${+m}월 ${+d}일`); }
      if (n.cat && n.cat !== o.c) o.c = n.cat;
      if (o.c !== was.c) done.push('항목 ' + o.c);
      if (o.t === 'spend' && n.pay && n.pay !== was.p) { o.p = n.pay; done.push('결제 수단 ' + PAY[n.pay]); }
      if (n.memo && !was.m.includes(n.memo)) { o.m = (was.m ? was.m + ', ' : '') + n.memo; o.m = o.m.slice(0, 60); done.push('메모에 "' + n.memo + '" 추가'); }
      input.value = ''; got.hidden = false; got.replaceChildren();
      const b = document.createElement('b'), p = document.createElement('span');
      b.textContent = `"${text}"`; p.textContent = done.length ? done.join(', ') : '바꿀 내용을 찾지 못했습니다. 아래 칸에서 직접 고쳐 주세요.'; got.append(b, p);
      if (done.length) { F.set(o); const u = document.createElement('button'); u.type = 'button'; u.textContent = '이 말 취소'; u.style.display = 'block'; u.onclick = () => { const now = F.get(); for (const k in was) if (o[k] !== was[k] && now[k] === o[k]) now[k] = was[k]; F.set(now); got.hidden = true; }; got.append(u); }
      return true;
    };
    go.onclick = apply;
    input.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); apply(); } };
    let v = null;
    if (window.gagyebuMic) { v = gagyebuMic('눌러서 말하기', (t) => { input.value = t; }, apply); line.before(v.mic, v.msg); }
    pending = { apply, quit: () => v?.quit() };
    return el;
  }
  // 적어 두고 반영하지 않은 말이 있으면, 먼저 반영해서 보여 준 뒤 다시 누르게 한다
  $('ed').addEventListener('submit', (e) => { if (!pending) return; pending.quit(); if (pending.apply()) { e.preventDefault(); e.stopImmediatePropagation(); $('ex').scrollIntoView({ block: 'end' }); } }, true);
  $('dlg').addEventListener('close', () => { pending?.quit(); pending = null; });

  // 여러 건을 한 화면에서 확인하고 한꺼번에 기록한다
  const T3 = { spend: '지출', save: '저축', income: '수입' }, many = document.createElement('dialog');
  many.id = 'many'; many.setAttribute('aria-labelledby', 'manyh'); document.body.append(many);
  let quitMany = () => {}; many.addEventListener('close', () => { quitMany(); many.replaceChildren(); });
  let lastDay = null; // 바로 앞에 넣은 사진의 마지막 날짜. 날짜 없는 뒷장에 쓴다
  function showList(got, r, blob) {
    const blobs = [blob].flat(); blob = blobs[0];
    if (got.days) { const m = mergeDays([got], Gagyebu.iso, lastDay); got.rows = m.rows; got.totals = m.totals; got.folded = m.folded; }
    got.rows = settleSms(got.rows);
    const today = Gagyebu.iso(new Date()), one = got.kind === 'items';
    // 표시가 없는 건은, 종류를 알 수 있는 건이 모두 같은 종류이면 그것을 따른다
    const spent = got.rows.some((x) => x.pay), clue = (x) => x.type || (!spent && (/월급|급여|상여|보너스|용돈|이자|수입/.test(x.cat0) || /(?:월급|급여|상여금?|보너스)$/.test(x.memo)) ? 'income' : null), known = new Set(got.rows.map(clue).filter(Boolean));
    const base = one ? 'spend' : known.size === 1 ? [...known][0] : 'spend';
    if (!one) {
      let day = null, follow = false;
      for (const x of got.rows) { if (x.date) day = x.date; else if (day || lastDay) { x.date = day || lastDay; x.guess = true; follow ||= !day; } }
      got.follow = follow; reconcile(got.rows, got.totals, Gagyebu.iso); lastDay = got.rows[got.rows.length - 1].date || lastDay;
    }
    const zeros = got.rows.filter((x) => x.zero && !x.over).length, full = got.rows.length; got.rows = got.rows.filter((x) => !x.zero);
    if (!got.rows.length) return say('사진에는 금액이 0원인 내역만 있습니다.');
    got.rows.forEach((x) => { x.date ||= r.date; }); markSaved(got.rows.filter((x) => !x.cancel && !x.voided), gagyebuOn, Gagyebu.iso); markMaybe(got.rows, gagyebuOn, Gagyebu.iso);
    let rows = got.rows.map((x) => {
      const t0 = one ? 'spend' : clue(x) || base, t = !one && t0 === 'spend' && Gagyebu.isSaving(x.cat0 + ' ' + x.memo) ? 'save' : t0, d = Gagyebu.iso(x.date || r.date || new Date()), { dup, over } = x;
      return { on: !dup && !over && !x.cancel && !x.voided, cancel: x.cancel, voided: x.voided, dup, over, maybe: one ? '' : x.maybe, near: x.near, guess: x.guess, noDate: !x.date && !r.date, t, a: x.amount, d, c: one && Gagyebu.catOf(t, x.memo) === '기타' ? Gagyebu.catOf(t, r.store) : Gagyebu.catOf(t, x.cat0 + ' ' + x.memo), m: x.memo, cat0: x.cat0, p: t === 'spend' ? Gagyebu.okPay(x.pay || (one ? r.pay : '')) : '', unsure: x.unsure, alt: x.alt };
    });
    many.innerHTML = '<h2 id="manyh" tabindex="-1" autofocus>사진으로 입력</h2><div class="pics"></div><p class="sum2"></p><p class="tot2"></p><button type="button" class="dup2"></button><button type="button" class="on2">체크가 꺼진 내역도 모두 체크</button><ul></ul><div class="all2"><p>모두 한꺼번에 바꾸기</p><div class="seg"></div><label class="day2">날짜 모두 바꾸기<input type="date"></label></div><div class="say2"><p>말로 바꿀 수도 있습니다.</p><div class="in2"><input autocomplete="off" aria-label="목록을 바꿀 말" placeholder="예: 모두 수입으로"><button type="button">반영</button></div><div class="got" role="status" hidden></div></div><div class="rows2"></div><p class="err2" role="alert" hidden></p><div class="acts"><button type="button">취소</button><button type="button" class="main"></button></div>';
    const q = (s) => many.querySelector(s), pics = q('.pics');
    for (const [i, f] of blobs.entries()) { const url = URL.createObjectURL(f), img = new Image(); img.alt = blobs.length > 1 ? `고른 사진 ${i + 1}` : '고른 사진'; img.onload = () => URL.revokeObjectURL(url); img.onclick = () => img.classList.toggle('full'); img.src = url; pics.append(img); }
    pics.classList.toggle('two', blobs.length > 1); pics.classList.toggle('lots', blobs.length > 2);
    const warn = [];
    if (got.follow) warn.push('날짜가 없는 사진이라 바로 앞에 넣은 사진의 날짜로 했습니다. 맞는지 확인해 주세요.');
    const kept = one ? 0 : rows.filter((x) => x.t === 'save' && !x.dup && !x.over).length; if (kept) warn.push(`펀드나 적금 같은 ${kept}건은 저축으로 넣었습니다.`);
    if (zeros) warn.push(`금액이 0원인 ${zeros}건은 뺐습니다.`);
    if (got.folded?.length) warn.push(`${got.folded.map((t) => `${t.date.getMonth() + 1}월 ${t.date.getDate()}일(${won(t.amount)})`).join(', ')}은 합계만 보이고 항목이 보이지 않아 넣지 않았습니다. 그 날짜를 펼친 사진을 넣어 주세요.`);
    if (got.failed) warn.push(`사진 ${got.failed}장은 읽지 못했습니다. 그 사진만 다시 넣어 주세요.`);
    if (!one && rows.some((x) => x.noDate)) warn.push('날짜가 없는 사진입니다. 아래에서 날짜를 정해 주세요. 지금은 오늘로 되어 있습니다.');
    if (one && !r.date) warn.push('날짜를 찾지 못해 오늘로 넣었습니다.');
    if (one && got.discount) warn.push('할인 금액은 빠져 있습니다. 금액을 확인해 주세요.');
    if (rows.some((x) => x.dup)) warn.push(`이미 기록한 것으로 보이는 ${rows.filter((x) => x.dup).length}건은 체크를 꺼 두었습니다.`);
    if (rows.some((x) => x.voided)) warn.push(`취소 문자가 함께 있는 결제 ${rows.filter((x) => x.voided).length}건은 체크를 꺼 두었습니다.`);
    if (rows.some((x) => x.cancel)) warn.push(`취소 문자 ${rows.filter((x) => x.cancel).length}건은 기록하지 않습니다. 취소된 결제를 전에 기록했다면 그 내역을 지워 주세요.`);
    if (rows.some((x) => x.maybe)) warn.push(`${rows.filter((x) => x.maybe).length}건은 날짜와 금액이 같은 기록이 이미 있습니다. 같은 결제이면 그 줄의 "목록에서 빼기"를 눌러 주세요.`);
    if (rows.some((x) => x.near)) warn.push(`${rows.filter((x) => x.near).length}건은 같은 날 같은 내역이 이미 있습니다. 두 번 쓴 돈이 아니면 체크를 꺼 주세요.`);
    if (rows.some((x) => x.over)) warn.push(`두 사진에 겹쳐 나온 ${rows.filter((x) => x.over).length}건은 한 번만 기록하도록 체크를 꺼 두었습니다.`);
    if (rows.some((x) => x.unsure)) warn.push('"금액 확인"이 붙은 건은 사진과 비교해 주세요.');
    q('ul').append(...warn.map((w) => Object.assign(document.createElement('li'), { textContent: w }))); q('ul').hidden = !warn.length;
    const el = (tag, o = {}, ...kids) => { const e = Object.assign(document.createElement(tag), o); e.append(...kids); return e; };
    let gone = [];
    const count = () => {
      const twice = rows.filter((x) => x.dup || x.over).length; q('.dup2').hidden = !twice; q('.dup2').textContent = `중복 ${twice}건 목록에서 지우기`;
      const on = rows.filter((x) => x.on), sum = Object.keys(T3).map((t) => [t, on.filter((x) => x.t === t).reduce((s, x) => s + x.a, 0)]).filter(([, n]) => n);
      q('.on2').hidden = on.length === rows.length;
      q('.sum2').textContent = `${blobs.length > 1 ? `사진 ${blobs.length}장` : '사진'}에서 ${rows.length}건을 찾았습니다. 사진의 건수와 같은지 확인해 주세요. 기록할 내역: ${sum.map(([t, n]) => `${T3[t]} ${won(n)}`).join(', ')}`;
      q('.main').textContent = on.length ? `${on.length}건 기록` : '고른 내역이 없습니다'; q('.main').disabled = !on.length;
      q('.all2 .seg').replaceChildren(...Object.keys(T3).map((t) => { const b = el('button', { type: 'button', textContent: T3[t] }); b.dataset.t = t; b.setAttribute('aria-pressed', rows.every((x) => x.t === t)); b.onclick = () => { rows.forEach((x) => { if (x.t !== t) { x.t = t; x.c = Gagyebu.catOf(t, x.cat0 + ' ' + x.m); if (t !== 'spend') x.p = ''; } }); paint(); q(`.all2 [data-t=${t}]`).focus(); }; return b; }));
      // 목록 위의 합계는 기록하지 않고 검산에만 쓴다
      const fit = [], off = [], md = (d) => { const [, mo, da] = d.split('-'); return `${+mo}월 ${+da}일`; };
      for (const t of got.totals || []) {
        const d = Gagyebu.iso(t.date), day = [...rows, ...gone].filter((x) => x.d === d && !x.over); if (!day.length) continue;
        const g = t.amount - day.reduce((s, x) => s + x.a, 0);
        if (!g) fit.push(got.totals.length > 1 ? md(d) : `${md(d)} ${won(t.amount)}`); else off.push(`${md(d)}은 사진에 적힌 합계 ${won(t.amount)}보다 ${won(Math.abs(g))} ${g > 0 ? '적습니다. 이어지는 사진이 있으면 함께 넣고, 없으면 금액을 확인해 주세요.' : '많습니다. 금액을 확인해 주세요.'}`);
      }
      const lines = [fit.length && `${fit.length > 3 ? `${fit.length}일치` : fit.join(', ')}${fit.length > 3 ? '는' : '은'} 내역의 합이 사진에 적힌 합계와 맞습니다. 합계는 기록하지 않습니다.`, ...off].filter(Boolean);
      q('.tot2').textContent = lines.join(' '); q('.tot2').hidden = !lines.length;
      q('.err2').hidden = true;
    };
    const paint = () => {
      q('.rows2').replaceChildren(...rows.map((x, i) => {
        const nm = `${i + 1}번째 `, on = el('input', { type: 'checkbox', checked: x.on, ariaLabel: nm + '기록하기' }), m = el('input', { value: x.m, ariaLabel: nm + '내용', placeholder: '내용', maxLength: 60 });
        const a = el('input', { value: x.a ? x.a.toLocaleString('ko-KR') : '', inputMode: 'numeric', ariaLabel: nm + '금액', className: 'amt' }), d = el('input', { type: 'date', value: x.d, ariaLabel: nm + '날짜' });
        const t = el('select', { ariaLabel: nm + '분류' }, ...Object.keys(T3).map((k) => el('option', { value: k, textContent: T3[k], selected: k === x.t }))), c = el('select', { ariaLabel: nm + '항목' }, ...Gagyebu.CATS[x.t].map((k) => el('option', { textContent: k, selected: k === x.c })));
        const box2 = el('div', { className: 'row2' + (x.on ? '' : ' off') }, on, m, a, d, t, c);
        on.onchange = () => { x.on = on.checked; box2.classList.toggle('off', !x.on); count(); };
        m.oninput = () => { x.m = m.value; }; d.onchange = () => { x.d = d.value; x.noDate = false; };
        a.oninput = () => { const n = a.value.replace(/\D/g, '').slice(0, 13); a.value = n ? (+n).toLocaleString('ko-KR') : ''; x.a = +n; count(); };
        t.onchange = () => { x.t = t.value; x.c = Gagyebu.catOf(x.t, x.cat0 + ' ' + x.m); if (x.t !== 'spend') x.p = ''; paint(); q('.rows2').children[i].querySelector('select').focus(); };
        c.onchange = () => { x.c = c.value; };
        if (x.t === 'spend') { const p = el('select', { ariaLabel: nm + '결제 수단', className: 'pay2' }, el('option', { value: '', textContent: '결제 수단 정하지 않음' }), ...Object.entries(Gagyebu.PAY).map(([k, n]) => el('option', { value: k, textContent: n, selected: k === x.p }))); p.onchange = () => { x.p = p.value; }; box2.append(p); }
        if (x.cancel || x.voided || x.unsure || x.maybe || x.near || x.dup || x.over || x.noDate || x.guess) {
          const n = el('p', { className: 'chk' }, [x.cancel && '취소 문자', x.voided && '취소된 결제', x.maybe && `중복일 수 있음: 같은 날 같은 금액의 "${x.maybe}"`, x.dup && '이미 있는 내역', x.over && '앞 사진과 겹친 내역', x.near && '같은 내역이 있습니다. 따로 쓴 돈이면 그대로 두세요', x.unsure && (x.a ? '금액 확인' : '금액을 읽지 못했습니다'), x.noDate && '날짜 확인', x.guess && '날짜는 앞 내역을 따름'].filter(Boolean).join(', '));
          if (x.alt) n.append(el('button', { type: 'button', textContent: `${won(x.alt)}으로`, onclick: () => { [x.a, x.alt] = [x.alt, x.a]; paint(); } }));
          if (x.maybe || x.near) n.append(el('button', { type: 'button', textContent: '목록에서 빼기', onclick: () => { gone = [...gone, x]; rows = rows.filter((y) => y !== x); paint(); } }));
          box2.append(n);
        }
        return box2;
      })); count();
    };
    q('.dup2').onclick = () => { input.value = '중복 삭제'; apply(); };
    q('.on2').onclick = () => { rows.forEach((x) => { x.on = true; }); paint(); };
    q('.day2').hidden = one ? false : !rows.some((x) => x.noDate || x.guess);
    q('.day2 input').value = rows[0]?.d || ''; q('.day2 input').onchange = (e) => { if (e.target.value) { rows.forEach((x) => { x.d = e.target.value; x.noDate = x.guess = false; }); paint(); } };
    const input = q('.say2 input'), said = q('.got');
    const apply = () => {
      const text = input.value.trim(); if (!text) return false;
      const was = rows, old = gone, n = listNote(text, rows, Gagyebu, new Date()); input.value = ''; said.hidden = false;
      said.replaceChildren(el('b', { textContent: `"${text}"` }), el('span', { textContent: n.done.length ? n.done.join(', ') : '바꿀 내용을 찾지 못했습니다. "모두 수입으로"처럼 말하거나 아래에서 직접 고쳐 주세요.' }));
      if (n.done.length) { if (n.rows.length < rows.length) gone = [...gone, ...rows.filter((x) => x.dup && !x.over)]; rows = n.rows; paint(); said.append(el('button', { type: 'button', textContent: '이 말 취소', onclick: () => { rows = was; gone = old; paint(); said.hidden = true; } })); }
      return true;
    };
    q('.in2 button').onclick = apply; input.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); apply(); } };
    const v = window.gagyebuMic?.('눌러서 말하기', (t) => { input.value = t; }, apply); if (v) q('.in2').before(v.mic, v.msg);
    quitMany = () => v?.quit();
    const [cancel, save] = q('.acts').children; cancel.onclick = () => many.close();
    if (one) q('.all2').before(el('button', { type: 'button', className: 'swap2', textContent: '합쳐서 한 건으로 기록', onclick: () => { const a = rows.filter((x) => x.on).reduce((s, x) => s + x.a, 0); many.close(); show({ ...r, amount: a || r.amount, sure: true }, blob, got); } }));
    save.onclick = async () => {
      v?.quit(); if (apply()) { said.scrollIntoView({ block: 'center' }); return; }
      const on = rows.filter((x) => x.on), bad = on.find((x) => !x.a || !x.d);
      if (bad) { q('.err2').textContent = `"${bad.m || '내용 없음'}"의 금액과 날짜를 넣어 주세요.`; q('.err2').hidden = false; return; }
      save.disabled = true;
      const done = await gagyebuAdd(on.map(({ t, a, d, c, m, p }) => ({ t, a, d, c, m: m.trim(), p }))); if (done) many.close(); else if (done === null) save.disabled = false; else { save.disabled = false; q('.err2').textContent = '저장하지 못했습니다. 잠시 뒤 다시 해 주세요.'; q('.err2').hidden = false; }
    };
    paint(); many.showModal(); many.scrollTop = 0;
  }

  function show(r, blob, got) {
    const d = Gagyebu.iso(r.date || new Date()), x = document.createElement('div'), url = URL.createObjectURL(blob);
    const warn = [];
    if (r.cancelled) warn.push('취소된 결제로 보입니다. 기록할지 확인해 주세요.');
    if (!r.amount) warn.push('금액을 찾지 못했습니다. 직접 넣어 주세요.');
    else if (!r.sure) warn.push('합계라고 적힌 금액은 찾지 못했습니다. 금액을 확인해 주세요.');
    if (r.askType) warn.push('들어온 돈인지 나간 돈인지 확인해 주세요.');
    if (!r.date) warn.push('날짜를 찾지 못해 오늘로 넣었습니다.');
    if (r.amount && gagyebuSame(d, r.amount)) warn.push('같은 날짜와 금액의 내역이 이미 있습니다.');
    x.innerHTML = '<img alt="고른 사진"><p>사진과 비교해 금액과 날짜를 확인해 주세요.</p><ul></ul><div class="eg"></div>';
    const [img, , ul, chips] = x.children;
    img.src = url; img.onload = () => URL.revokeObjectURL(url); img.onclick = () => img.classList.toggle('full');
    ul.append(...warn.map((w) => Object.assign(document.createElement('li'), { textContent: w }))); ul.hidden = !warn.length;
    if (r.amounts.length > 1) for (const a of r.amounts) { const b = document.createElement('button'); b.type = 'button'; b.textContent = won(a); b.onclick = () => { $('eamt').value = String(a); $('eamt').dispatchEvent(new Event('input')); }; chips.append(b); }
    if (got?.kind === 'items') { const b = document.createElement('button'); b.type = 'button'; b.className = 'swap2'; b.textContent = `항목별로 나눠 기록 (${got.rows.length}건)`; b.onclick = () => { $('dlg').close(); showList(got, r, blob); }; chips.after(b); }
    x.append(noteBox());
    gagyebuNew({ t: r.type, a: r.amount, d, m: r.store, p: r.pay, src: r.text }, x);
  }

  // 문자가 한 통이면 두 번 읽은 것 중 나은 이름을 쓴다
  const oneOf = ({ one }) => (one?.memo ? { store: one.memo, ...(one.amount && !one.unsure ? { amount: one.amount, sure: true } : {}), ...(one.date ? { date: one.date } : {}) } : {});
  // 사진 여러 장을 차례로 읽어 한 목록으로 잇는다
  async function readMany(files) {
    const mine = ++job, parts = [], totals = [], days = []; let failed = 0, r0 = null; $('scan').disabled = true; box.hidden = false; say('');
    try {
      for (const [i, f] of files.entries()) {
        label = `사진 ${i + 1}/${files.length}: `;
        let out = null; try { out = await read(f, mine); } catch {}
        if (mine !== job) return;
        stop();
        if (!out) { failed++; continue; }
        const r = parseReceipt(out.text, new Date());
        if (out.got.days) { days.push(out.got); continue; }
        totals.push(...(out.got.auto && out.got.totals || []));
        if (out.got.auto) parts.push(out.got.rows.map((x) => ({ ...x, src: i, date: x.date || (out.got.kind === 'items' ? r.date : null), pay: out.got.kind === 'items' ? r.pay : x.pay })));
        else if (Object.assign(r, oneOf(out)).amount) parts.push([{ src: i, date: r.date, cat0: '', memo: r.store, amount: r.amount, type: r.type, pay: r.pay, unsure: !r.sure, alt: 0, cancel: r.cancelled }]);
        else failed++;
      }
      const m = days.length ? mergeDays(days, Gagyebu.iso, lastDay) : { rows: [], totals: [], folded: [] }; totals.unshift(...m.totals);
      const rows = [...m.rows, ...joinPhotos(parts)];
      if (rows.length) showList({ kind: 'list', rows, failed, totals, folded: m.folded }, { date: null, pay: '' }, files);
      else say(navigator.onLine === false && !window.Tesseract ? '처음 한 번은 인터넷이 필요합니다. 연결한 뒤 다시 해 주세요.' : '사진에서 내역을 읽지 못했습니다. 더 밝고 또렷한 사진으로 다시 해 주세요.');
    } finally { label = ''; if (mine === job) { stop(); box.hidden = true; $('scan').disabled = false; } }
  }

  // 다른 가계부의 즐겨찾기 화면 캡처로 고정 지출을 채운다. 사진은 휴대폰 안에서만 읽는다
  {
    const b = Object.assign(document.createElement('button'), { type: 'button', id: 'fvscan', className: 'wide', textContent: '캡처 사진에서 가져오기' }), f = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', multiple: true, hidden: true, id: 'fvphoto' }), p = Object.assign(document.createElement('p'), { id: 'fvmsg', className: 'sub', hidden: true }); p.setAttribute('role', 'status');
    $('fvalll').before(b, f, p); let run = 0, w = null; const tell = (s) => { p.textContent = s; p.hidden = !s; }, end = () => { w?.terminate().catch(() => {}); w = null; b.disabled = false; };
    $('favd').addEventListener('close', () => { run++; end(); tell(''); });
    b.onclick = () => f.click();
    f.onchange = async () => {
      const files = [...f.files].slice(0, 10); f.value = ''; if (!files.length) return;
      const mine = ++run, all = []; b.disabled = true; let failed = 0;
      try {
        for (const [i, file] of files.entries()) {
          const head = files.length > 1 ? `사진 ${i + 1}/${files.length}: ` : ''; tell(head + '글자를 읽는 중입니다. 처음에는 조금 더 걸립니다.');
          try {
            const pic = await prep(await cropCard(file)), o = { tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' }; if (mine !== run) return;
            const made = await reader(() => {}); if (mine !== run) { made.terminate(); return; } w = made;
            await w.setParameters(o); const one = favRows((await w.recognize(pic)).data.text); if (mine !== run) return;
            await w.reinitialize('kor', 1); await w.setParameters(o);
            const c = Object.assign(document.createElement('canvas'), { width: Math.round(pic.width * .75), height: Math.round(pic.height * .75) }), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(pic, 0, 0, c.width, c.height);
            const two = favRows((await w.recognize(c)).data.text); if (mine !== run) return;
            for (const r of joinFavs(two, one)) if (!all.some((x) => x.m.replace(/\s/g, '') === r.m.replace(/\s/g, '') && x.a === r.a)) all.push(r);
          } catch (e) { if (mine !== run) return; if (!window.Tesseract) throw e; failed++; }
          w?.terminate().catch(() => {}); w = null;
        }
        if (all.length) gagyebuFavs(all);
        const chk = all.filter((r) => r.check).length;
        tell((all.length ? `${all.length}건을 찾았습니다. 사진과 비교해 이름과 금액을 확인한 뒤 저장하세요. 지울 줄은 왼쪽을 체크하세요.${chk ? ` 금액이 확실하지 않은 ${chk}건은 빨간 테두리로 표시했습니다.` : ''}` : '사진에서 이름과 금액을 찾지 못했습니다. 즐겨찾기 목록이 보이는 화면을 캡처해 주세요.') + (failed ? ` 사진 ${failed}장은 읽지 못했습니다.` : ''));
      } catch { if (mine === run) tell(navigator.onLine === false ? '처음 한 번은 인터넷이 필요합니다. 연결한 뒤 다시 해 주세요.' : '사진을 읽지 못했습니다. 잠시 뒤 다시 해 주세요.'); }
      finally { if (mine === run) end(); }
    };
  }
  $('scan').onclick = () => { say(''); $('photo').click(); };
  box.lastChild.onclick = () => { job++; stop(); box.hidden = true; $('scan').disabled = false; };
  $('photo').onchange = async () => {
    const files = [...$('photo').files], f = files[0]; $('photo').value = ''; if (!f) return;
    if (files.length > 10) return say('사진은 한 번에 10장까지 넣을 수 있습니다.');
    if (files.length > 1) return readMany(files);
    const mine = ++job; $('scan').disabled = true; box.hidden = false; say('');
    try {
      const out = await read(f, mine);
      if (mine !== job || !out) return;
      const { text, got } = out;
      const r = Object.assign(parseReceipt(text, new Date()), oneOf(out));
      if (got.auto) showList(got, r, f);
      else if (!r.amount && !r.date && !r.store) say('글자를 읽지 못했습니다. 밝은 곳에서 영수증이 화면에 가득 차게 다시 찍어 주세요.');
      else show(r, f, got);
    } catch (e) {
      if (mine === job) say(e?.name === 'EncodingError' ? '이 사진은 열 수 없습니다. 화면 캡처나 JPG 사진으로 해 주세요.' : navigator.onLine === false ? '처음 한 번은 인터넷이 필요합니다. 연결한 뒤 다시 해 주세요.' : '사진을 읽지 못했습니다. 잠시 뒤 다시 해 주세요.');
    } finally { if (mine === job) { stop(); box.hidden = true; $('scan').disabled = false; } }
  };
}

// 이미 기록한 내역에서 중복과, 합계가 내역으로 들어간 것을 찾아 한꺼번에 지운다
(() => {
  const box = document.createElement('dialog'), won = (n) => n.toLocaleString('ko-KR') + '원'; box.id = 'dups'; box.setAttribute('aria-labelledby', 'duph'); document.body.append(box);
  box.addEventListener('close', () => box.replaceChildren());
  const el = (t, o = {}, ...k) => { const e = Object.assign(document.createElement(t), o); e.append(...k); return e; };
  const asks = (s) => /중복|겹[치친쳐]|똑같은/.test(s) && /삭제|지워|지우|빼|없애|제거|정리|찾/.test(s) && !/\d\s?원|\d{4,}/.test(s);
  function open() {
    const found = findDups(gagyebuAll()), lines = found.map((x) => ({ ...x, on: false }));
    const list = el('div', { className: 'dl' }), go = el('button', { type: 'button', className: 'main' }), close = el('button', { type: 'button', textContent: found.length ? '취소' : '닫기', onclick: () => box.close() });
    const count = () => { const n = lines.filter((x) => x.on).length; go.textContent = n ? `${n}건 삭제` : '고른 내역이 없습니다'; go.disabled = !n; every.checked = n === lines.length; every.indeterminate = n > 0 && n < lines.length; };
    const every = el('input', { type: 'checkbox', onchange: () => { for (const x of lines) x.on = x.box.checked = every.checked; count(); } });
    if (lines.length > 1) list.append(el('label', { className: 'every' }, every, el('span', { textContent: `${lines.length}건 모두 선택` })));
    for (const x of lines) {
      const c = x.box = el('input', { type: 'checkbox', checked: false, onchange: () => { x.on = c.checked; count(); } }), [, m, d] = x.e.d.split('-');
      list.append(el('label', {}, c, el('span', {}, `${+m}월 ${+d}일 ${x.e.m || x.e.c}`, el('small', { textContent: x.why })), el('b', { textContent: won(x.e.a) })));
    }
    go.onclick = async () => { go.disabled = true; if (await gagyebuRemove(lines.filter((x) => x.on).map((x) => x.e))) box.close(); else count(); };
    box.replaceChildren(el('h2', { id: 'duph', tabIndex: -1, autofocus: true, textContent: '중복 내역 정리' }),
      el('p', { textContent: found.length ? `모든 달에서 ${found.length}건을 찾았습니다. 실제로 두 번 쓴 돈일 수도 있으니, 잘못 들어간 내역만 체크해 주세요. 같은 내역이 한 건은 남습니다.` : '중복된 내역이 없습니다. 날짜, 금액, 내용이 모두 같은 내역을 찾습니다.' }),
      list, el('div', { className: 'acts' }, close, ...(found.length ? [go] : [])));
    count(); box.showModal(); box.scrollTop = 0;
  }
  window.gagyebuAsk = (s, go) => { if (!asks(s)) return false; if (go) open(); return true; };
  const b = el('button', { type: 'button', id: 'dupbtn', textContent: '중복 내역 정리', onclick: open }); document.querySelector('.tools').append(b);
})();
