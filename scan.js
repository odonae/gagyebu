// 사진으로 입력: 휴대폰 안에서 글자를 읽는다. 사진은 어디에도 보내거나 저장하지 않는다.
{
  const $ = (i) => document.getElementById(i), won = (n) => n.toLocaleString('ko-KR') + '원';
  const row = document.createElement('div');
  row.innerHTML = '<button type="button" id="scan"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.500"/></svg><span>사진으로 입력</span></button><input id="photo" type="file" accept="image/*" hidden><div id="scanning" hidden><p role="status"></p><i><i></i></i><button type="button">그만두기</button></div><p id="scanmsg" role="status" hidden></p>';
  ($('mic') || $('say')).after(row);
  const box = $('scanning'), msg = $('scanmsg'), bar = box.querySelector('i i');
  const say = (s) => { msg.textContent = s; msg.hidden = !s; };
  const step = (s, f) => { box.firstChild.textContent = s; bar.style.width = Math.round(f * 100) + '%'; };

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
  let job = 0, worker = null;
  const stop = () => { worker?.terminate().catch(() => {}); worker = null; };
  async function read(blob, mine) {
    step('사진을 준비하는 중', .02);
    const pic = await prep(blob);
    if (mine !== job) return null;
    step('글자 읽는 기능을 준비하는 중. 처음에는 약 9MB를 내려받습니다', .08);
    if (!window.Tesseract) await script('ocr-main.js');
    const base = new URL('./', location.href).href;
    const made = await Tesseract.createWorker(['kor', 'eng'], 1, {
      workerPath: base + 'ocr-worker.js', corePath: base + (simd() ? 'ocr-core-simd.js' : 'ocr-core.js'), langPath: base.replace(/\/$/, ''),
      workerBlobURL: false, cacheMethod: 'none', errorHandler: () => {},
      logger: (m) => { if (mine === job && m.status === 'recognizing text') step('글자를 읽는 중', .3 + m.progress * .7); },
    });
    if (mine !== job) { made.terminate(); return null; }
    worker = made; step('글자를 읽는 중', .3);
    await made.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
    return (await made.recognize(pic)).data.text;
  }

  // 사진 내용에 말로 보태기. 말에 나온 것만 바꾸고, 무엇이 바뀌었는지 보여 준다.
  let pending = null;
  function noteBox() {
    const el = document.createElement('div'), F = window.gagyebuForm, PAY = { card: '카드', cash: '현금', bank: '계좌이체' }, T = { spend: '지출', save: '저축', income: '수입' };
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

  function show(r, blob) {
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
    x.append(noteBox());
    gagyebuNew({ t: r.type, a: r.amount, d, m: r.store, p: r.pay, src: r.text }, x);
  }

  $('scan').onclick = () => { say(''); $('photo').click(); };
  box.lastChild.onclick = () => { job++; stop(); box.hidden = true; $('scan').disabled = false; };
  $('photo').onchange = async () => {
    const f = $('photo').files[0]; $('photo').value = ''; if (!f) return;
    const mine = ++job; $('scan').disabled = true; box.hidden = false; say('');
    try {
      const text = await read(f, mine);
      if (mine !== job) return;
      const r = parseReceipt(text, new Date());
      if (!r.amount && !r.date && !r.store) say('글자를 읽지 못했습니다. 밝은 곳에서 영수증이 화면에 가득 차게 다시 찍어 주세요.');
      else show(r, f);
    } catch (e) {
      if (mine === job) say(e?.name === 'EncodingError' ? '이 사진은 열 수 없습니다. 화면 캡처나 JPG 사진으로 해 주세요.' : navigator.onLine === false ? '처음 한 번은 인터넷이 필요합니다. 연결한 뒤 다시 해 주세요.' : '사진을 읽지 못했습니다. 잠시 뒤 다시 해 주세요.');
    } finally { if (mine === job) { stop(); box.hidden = true; $('scan').disabled = false; } }
  };
}
