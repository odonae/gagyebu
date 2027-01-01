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
    const text = (await made.recognize(pic)).data.text, got = parseRows(text, new Date());
    if (!got.rows.length || mine !== job) return { text, got };
    // 여러 건이면 다른 설정으로 한 번 더 읽어 금액을 맞춰 본다
    step('금액을 한 번 더 확인하는 중', .9);
    await made.setParameters({ tessedit_pageseg_mode: '4' });
    const again = parseRows((await made.recognize(pic)).data.text, new Date());
    got.rows = crossCheck(got.rows, again.kind === got.kind ? again.rows : []);
    return { text, got };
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

  // 여러 건을 한 화면에서 확인하고 한꺼번에 기록한다
  const T3 = { spend: '지출', save: '저축', income: '수입' }, many = document.createElement('dialog');
  many.id = 'many'; many.setAttribute('aria-labelledby', 'manyh'); document.body.append(many);
  let quitMany = () => {}; many.addEventListener('close', () => { quitMany(); many.replaceChildren(); });
  function showList(got, r, blob) {
    const today = Gagyebu.iso(new Date()), one = got.kind === 'items';
    // 표시가 없는 건은, 종류를 알 수 있는 건이 모두 같은 종류이면 그것을 따른다
    const clue = (x) => x.type || (/월급|급여|상여|보너스|용돈|이자|수입/.test(x.cat0 + ' ' + x.memo) ? 'income' : null), known = new Set(got.rows.map(clue).filter(Boolean));
    const base = one ? 'spend' : known.size === 1 ? [...known][0] : 'spend';
    let rows = got.rows.map((x) => {
      const t = one ? 'spend' : clue(x) || base, d = Gagyebu.iso(x.date || r.date || new Date()), dup = !!x.amount && !!gagyebuSame(d, x.amount);
      return { on: !dup, dup, t, a: x.amount, d, c: one && Gagyebu.catOf(t, x.memo) === '기타' ? Gagyebu.catOf(t, r.store) : Gagyebu.catOf(t, x.cat0 + ' ' + x.memo), m: x.memo, cat0: x.cat0, p: t === 'spend' && one ? r.pay : '', unsure: x.unsure, alt: x.alt };
    });
    many.innerHTML = '<h2 id="manyh" tabindex="-1" autofocus>사진으로 입력</h2><img alt="고른 사진"><p class="sum2"></p><ul></ul><div class="all2"><p>모두 한꺼번에 바꾸기</p><div class="seg"></div></div><div class="say2"><p>말로 바꿀 수도 있습니다.</p><div class="in2"><input autocomplete="off" aria-label="목록을 바꿀 말" placeholder="예: 모두 수입으로"><button type="button">반영</button></div><div class="got" role="status" hidden></div></div><div class="rows2"></div><p class="err2" role="alert" hidden></p><div class="acts"><button type="button">취소</button><button type="button" class="main"></button></div>';
    const q = (s) => many.querySelector(s), url = URL.createObjectURL(blob), img = q('img');
    img.src = url; img.onload = () => URL.revokeObjectURL(url); img.onclick = () => img.classList.toggle('full');
    const warn = [];
    if (one && !r.date) warn.push('날짜를 찾지 못해 오늘로 넣었습니다.');
    if (one && got.discount) warn.push('할인 금액은 빠져 있습니다. 금액을 확인해 주세요.');
    if (rows.some((x) => x.dup)) warn.push('이미 있는 내역과 날짜, 금액이 같은 건은 체크를 꺼 두었습니다.');
    if (rows.some((x) => x.unsure)) warn.push('"금액 확인"이 붙은 건은 사진과 비교해 주세요.');
    q('ul').append(...warn.map((w) => Object.assign(document.createElement('li'), { textContent: w }))); q('ul').hidden = !warn.length;
    const el = (tag, o = {}, ...kids) => { const e = Object.assign(document.createElement(tag), o); e.append(...kids); return e; };
    const count = () => {
      const on = rows.filter((x) => x.on), sum = Object.keys(T3).map((t) => [t, on.filter((x) => x.t === t).reduce((s, x) => s + x.a, 0)]).filter(([, n]) => n);
      q('.sum2').textContent = `사진에서 ${rows.length}건을 찾았습니다. ${sum.map(([t, n]) => `${T3[t]} ${won(n)}`).join(', ')}`;
      q('.main').textContent = on.length ? `${on.length}건 기록` : '고른 내역이 없습니다'; q('.main').disabled = !on.length;
      q('.all2 .seg').replaceChildren(...Object.keys(T3).map((t) => { const b = el('button', { type: 'button', textContent: T3[t] }); b.dataset.t = t; b.setAttribute('aria-pressed', rows.every((x) => x.t === t)); b.onclick = () => { rows.forEach((x) => { if (x.t !== t) { x.t = t; x.c = Gagyebu.catOf(t, x.cat0 + ' ' + x.m); if (t !== 'spend') x.p = ''; } }); paint(); q(`.all2 [data-t=${t}]`).focus(); }; return b; }));
      q('.err2').hidden = true;
    };
    const paint = () => {
      q('.rows2').replaceChildren(...rows.map((x, i) => {
        const nm = `${i + 1}번째 `, on = el('input', { type: 'checkbox', checked: x.on, ariaLabel: nm + '기록하기' }), m = el('input', { value: x.m, ariaLabel: nm + '내용', placeholder: '내용', maxLength: 60 });
        const a = el('input', { value: x.a ? x.a.toLocaleString('ko-KR') : '', inputMode: 'numeric', ariaLabel: nm + '금액', className: 'amt' }), d = el('input', { type: 'date', value: x.d, ariaLabel: nm + '날짜' });
        const t = el('select', { ariaLabel: nm + '분류' }, ...Object.keys(T3).map((k) => el('option', { value: k, textContent: T3[k], selected: k === x.t }))), c = el('select', { ariaLabel: nm + '항목' }, ...Gagyebu.CATS[x.t].map((k) => el('option', { textContent: k, selected: k === x.c })));
        const box2 = el('div', { className: 'row2' + (x.on ? '' : ' off') }, on, m, a, d, t, c);
        on.onchange = () => { x.on = on.checked; box2.classList.toggle('off', !x.on); count(); };
        m.oninput = () => { x.m = m.value; }; d.onchange = () => { x.d = d.value; };
        a.oninput = () => { const n = a.value.replace(/\D/g, '').slice(0, 13); a.value = n ? (+n).toLocaleString('ko-KR') : ''; x.a = +n; count(); };
        t.onchange = () => { x.t = t.value; x.c = Gagyebu.catOf(x.t, x.cat0 + ' ' + x.m); if (x.t !== 'spend') x.p = ''; paint(); q('.rows2').children[i].querySelector('select').focus(); };
        c.onchange = () => { x.c = c.value; };
        if (x.unsure || x.dup) {
          const n = el('p', { className: 'chk' }, x.unsure ? (x.a ? '금액 확인' : '금액을 읽지 못했습니다') : '이미 있는 내역');
          if (x.alt) n.append(el('button', { type: 'button', textContent: `${won(x.alt)}으로`, onclick: () => { [x.a, x.alt] = [x.alt, x.a]; paint(); } }));
          box2.append(n);
        }
        return box2;
      })); count();
    };
    const input = q('.say2 input'), said = q('.got');
    const apply = () => {
      const text = input.value.trim(); if (!text) return false;
      const was = rows, n = listNote(text, rows, Gagyebu, new Date()); input.value = ''; said.hidden = false;
      said.replaceChildren(el('b', { textContent: `"${text}"` }), el('span', { textContent: n.done.length ? n.done.join(', ') : '바꿀 내용을 찾지 못했습니다. "모두 수입으로"처럼 말하거나 아래에서 직접 고쳐 주세요.' }));
      if (n.done.length) { rows = n.rows; paint(); said.append(el('button', { type: 'button', textContent: '이 말 취소', onclick: () => { rows = was; paint(); said.hidden = true; } })); }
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
      if (await gagyebuAdd(on.map(({ t, a, d, c, m, p }) => ({ t, a, d, c, m: m.trim(), p })))) many.close(); else { save.disabled = false; q('.err2').textContent = '저장하지 못했습니다. 잠시 뒤 다시 해 주세요.'; q('.err2').hidden = false; }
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

  $('scan').onclick = () => { say(''); $('photo').click(); };
  box.lastChild.onclick = () => { job++; stop(); box.hidden = true; $('scan').disabled = false; };
  $('photo').onchange = async () => {
    const f = $('photo').files[0]; $('photo').value = ''; if (!f) return;
    const mine = ++job; $('scan').disabled = true; box.hidden = false; say('');
    try {
      const out = await read(f, mine);
      if (mine !== job || !out) return;
      const { text, got } = out;
      const r = parseReceipt(text, new Date());
      if (got.auto) showList(got, r, f);
      else if (!r.amount && !r.date && !r.store) say('글자를 읽지 못했습니다. 밝은 곳에서 영수증이 화면에 가득 차게 다시 찍어 주세요.');
      else show(r, f, got);
    } catch (e) {
      if (mine === job) say(e?.name === 'EncodingError' ? '이 사진은 열 수 없습니다. 화면 캡처나 JPG 사진으로 해 주세요.' : navigator.onLine === false ? '처음 한 번은 인터넷이 필요합니다. 연결한 뒤 다시 해 주세요.' : '사진을 읽지 못했습니다. 잠시 뒤 다시 해 주세요.');
    } finally { if (mine === job) { stop(); box.hidden = true; $('scan').disabled = false; } }
  };
}
