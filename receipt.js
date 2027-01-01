// 사진에서 읽은 글자 -> 가계부 항목 후보. 글자가 조금 틀리거나 띄어쓰기가 섞여도 찾는다.
// parseReceipt(text, now) -> {type, amount, amounts:[...], date, store, pay, cancelled}
(function (root) {
  const squeeze = (s) => s.replace(/([가-힣])\s+(?=[가-힣])/g, '$1');
  const MONEY = /(?<![\d*.,/:]|[\d*]-)(\d{1,3}(?:\s?[,.]\s?\d{3})+|\d{3,8}(?=\s?원))(?!\d|[-:/]\d|\s?[,.]\s?\d)/g;
  const moneys = (s) => [...s.matchAll(MONEY)].map((m) => +m[1].replace(/\D/g, '')).filter((n) => n >= 10 && n < 1e10);
  const TOTAL = [/받을금액|결제금액|승인금액|청구금액|이용금액|거래금액|총결제|결제합계/, /합계|총액|총금액|판매금액/, /카드결제|신용카드|체크카드|일시불|출금|사용금액/];
  const NOT = /부가세|부가가치|과세|면세|공급가|할인|거스름|받은금액|받은돈|잔액|포인트|적립|누적|한도|단가/;

  function findDate(t, now) {
    const ok = (y, m, d) => { const x = new Date(y, m - 1, d); return m >= 1 && m <= 12 && x.getDate() === d ? x : null; };
    const y = now.getFullYear(), hit = [];
    for (const m of t.matchAll(/(?<!\d)(20\d\d|\d\d)\s?[-./년]\s?(\d{1,2})\s?[-./월]\s?(\d{1,2})(?!\d)/g)) hit.push(ok(+m[1] < 100 ? 2000 + +m[1] : +m[1], +m[2], +m[3]));
    if (!hit.some(Boolean)) for (const m of t.matchAll(/(?<![\d\-/.])(\d{1,2})\s?[/월]\s?(\d{1,2})(?![\d\-/.])/g)) { const x = ok(y, +m[1], +m[2]); hit.push(x && x > now ? ok(y - 1, +m[1], +m[2]) : x); }
    // 앞날이거나 2년 넘게 지난 날짜는 잘못 읽은 것으로 본다
    return hit.find((x) => x && x <= now && now - x < 2 * 366 * 864e5) || null;
  }

  const TOTALWORD = /합\s*계|총\s*계|총\s*액|총금액|판매금액|받을\s*금액|결제\s*금액|청구\s*금액|승인\s*금액/;
  const SKIP = /잔액|누적|부가세|공급가|과세|면세|할인|거스름|받은\s?금액|포인트|적립|한도|소계|카드|승인|현금|사업자|전화|번호|tel/i;
  // 캡처에 섞인 광고 문구. 가게 이름으로 쓰지 않는다
  const AD = /무료로|시작하기|자세히\s?보기|더\s?알아보기|지금\s?설치|설치하기|다운로드|광고|바로가기|혜택\s?받기/;
  const nameOf = (s) => s.replace(/^[^가-힣A-Za-z0-9(]+|[^가-힣A-Za-z0-9)]+$/g, '').replace(/\s+/g, ' ').trim();
  const signOf = (l, i) => (/[-−–]\s?[₩￦\\W]?\s?$/.test(l.slice(0, i)) ? 'spend' : /\+\s?[₩￦\\W]?\s?$/.test(l.slice(0, i)) ? 'income' : null);

  // 목록 화면(다른 가계부나 은행 앱). 날짜는 줄마다 있거나, 묶음 위에 한 번만 있다.
  // 금액이 있는 줄은 버리지 않는다. 날짜나 금액을 못 읽었으면 비워 두고 사람이 채우게 한다.
  const WEEK = '[월화수목금토일]', SUMMARY = /잔액|누적|합\s*계|총\s*[계액]|소계|한도|예산|^\s*(?:이번\s?달\s?|\d{1,2}월\s?)?총?\s?(?:지출|수입|저축)\s?(?:금액|내역)?\s*[:：]?\s*[₩￦\\W+\-]?\s?[\d,]+\s?원?$/;
  // 결제 수단이 적힌 칸. 내용이 아니라 결제 수단으로 쓴다
  const PAYCOL = /^[^가-힣A-Za-z0-9]*(현금|자동\s?이체|계좌\s?이체|이체|(?:체크|신용)?카드|(?:현대|신한|국민|KB|삼성|롯데|하나|우리|농협|NH|비씨|BC|씨티|카카오|토스)(?:카드|페이|뱅크)?(?:\([^)\s]{0,6}\))?)[\s_、。.|]+(?=\S)/;
  const payOf = (s) => (/현금/.test(s) ? 'cash' : /이체/.test(s) ? 'bank' : s ? 'card' : '');
  function listRows(text, now) {
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean), out = [];
    const DATE = /^[^\d가-힣A-Za-z]*((?:(?:20)?\d\d\s?[-./년]\s?)?\d{1,2}\s?[-./월]\s?\d{1,2}일?)(?=\D|$)/;
    const toDate = (x) => findDate(x.replace(/^(\d{1,2})\s?[-.]\s?(\d{1,2})일?$/, '$1/$2'), now);
    const loose = (l) => { const m = l.match(/^[^\d가-힣A-Za-z]*(\d{2})\s?[:;·~]?\s?(\d{2})(?=\s+\S)/); return m && { len: m[0].length, d: toDate(m[1] + '/' + m[2]), colon: /[:;]/.test(m[0]) }; };
    const strict = lines.filter((l) => { const m = l.match(DATE); return m && toDate(m[1]) && /[가-힣]/.test(l.slice(m[0].length).replace(new RegExp(`^\\s*\\(?${WEEK}(?:요일)?\\)?(?=\\s|$)`), '')); }).length;
    const bare = lines.filter((l) => { const x = loose(l); return x?.d && !x.colon; }).length;
    const timeList = lines.filter((l) => /^\d{1,2}:\d{2}\D/.test(l) && /[가-힣]/.test(l)).length >= 3;
    let last = null, heads = 0, dated = 0, timed = 0; const totals = [];
    for (const l of lines) {
      const m = l.match(DATE); let d = m && toDate(m[1]), rest = d ? l.slice(m[0].length) : l;
      // "12-30"의 줄표를 못 읽어 "1230"이나 "12:30"이 된 줄
      if (!d) { const x = loose(l); if (x?.d && (strict || (!x.colon && bare >= 2))) { d = x.d; rest = l.slice(x.len); } }
      const week = new RegExp(`^\\s*\\(?${WEEK}(?:요일)?\\)?(?=[\\s|_]|$)`), hadWeek = week.test(rest); if (d) rest = rest.replace(week, '');
      const time = /^\s*\d{1,2}:\d{2}(?::\d{2})?/.test(rest); rest = rest.replace(/^\s*\d{1,2}:\d{2}(?::\d{2})?/, '');
      let hit = [...rest.matchAll(MONEY)][0], at = hit?.index, amount = hit ? +hit[1].replace(/\D/g, '') : 0;
      if (!hit) { const k = rest.match(/(?:[₩￦\\]|(?<![A-Za-z])[Ww])\s?(\d{2,3})$/) || (d && rest.match(/\s(\d{2}0)$/)); if (k) { hit = k; at = k.index; amount = +k[1]; } }
      const zero = !hit && /(?:[₩￦\\]|(?<![A-Za-z])[Ww])\s?[0Oo]$|\s0\s?원$/.test(rest); if (zero) at = rest.search(/\S*\s?[0Oo]\s?원?$/);
      // 금액 자리에 숫자가 섞인 말이 있는데 금액으로 읽히지 않는 것. 버리지 않고 빈 금액으로 남긴다
      const odd = !hit && !zero && rest.match(/(?:\s{2,}|\s(?=[₩￦\\W]))\S*\d\S*원?$|\S*\d[\d,. ]{3,}원?$/), broken = !!odd && /[가-힣]/.test(rest.slice(0, odd.index)) && (!!d || time || /[₩￦\\]\s?\S*\d|\d[\d,. ]{3,}원?$/.test(odd[0])) && !(!d && !time && AD.test(squeeze(rest)));
      if (broken) at = odd.index;
      let head = at === undefined ? rest : rest.slice(0, at);
      // ₩를 글자로 잘못 읽어 금액에 붙은 것
      head = head.trimEnd().replace(/(\s{2,})(?:[^\s\d]{1,2}|[₩￦\\W]?\d[₩￦\\W]?)$/, '$1').replace(/[₩￦\\W+\-−–\s]+$/, '');
      let paid = ''; const pc = head.match(PAYCOL); if (pc) { paid = payOf(pc[1]); head = head.slice(pc[0].length); }
      // "20-17.이름"처럼 번호를 붙인 내용은 번호부터가 내용이다
      const tag = head.match(/(\d{1,2}-\d{1,2})[^\s가-힣A-Za-z0-9]{1,3}(?=\S)/); if (tag) head = `${tag[1]}.${head.slice(tag.index + tag[0].length)}`;
      const parts = head.split(/\s*[、_。，|·]+\s*|\s{2,}/).map(nameOf).filter(Boolean);
      if (parts.length === 1) { const w = parts[0].match(/^(기타|월급|급여|식비|교통비?|생활비?|쇼핑|카페|의료비?|용돈|저축|이자|문화|교육비?|통신비?|주거|경조사|부수입|상여금?|보너스)\s(.+)/); if (w) parts.splice(0, 1, w[1], w[2]); }
      const memo = (parts.length > 1 ? parts.slice(1) : parts).join(' ').replace(/([가-힣])\s(?=[가-힣]$)/g, '$1').replace(/(?:4시|41|4|시)\^(?=보험)/, 'AIA');
      // 묶음 위의 날짜 줄. 그날 합계가 같이 있어도 내역이 아니다
      if (d && !memo) { if (!time) { last = d; if (amount) totals.push({ date: d, amount }); if (hadWeek || /월/.test(m?.[1] || '')) heads++; else heads += .5; } continue; }
      if (SUMMARY.test(d ? rest.replace(/^\s*\S+/, '') : l) && !(d && parts.length > 1)) continue;
      if (!hit && !broken && !zero && !((d ? !time : time && timeList) && /[가-힣]{2}/.test(memo))) continue;
      if (!/[가-힣A-Za-z]/.test(memo)) continue;
      if (d) { last = d; dated++; }
      if (time) timed++;
      out.push({ date: d || last, dated: !!d, pay: paid, zero, raw: broken ? rest.slice(at).replace(/\D/g, '') : '', cat0: parts.length > 1 ? parts[0] : '', memo: memo.slice(0, 40), amount, type: hit ? signOf(rest, at + (hit[0].length > hit[1].length ? 1 : 0)) : null });
    }
    // 항목 칸이 있는 표에서, 항목을 잘못 읽은 기호가 내용 앞에 붙은 것을 뗀다
    if (out.filter((r) => r.cat0).length * 2 >= out.length) for (const r of out) if (!r.cat0) r.memo = r.memo.replace(/^[A-Za-z0-9\])[(]{1,4}\s(?=[가-힣])/, '');
    return { rows: out, dated, heads, timed, totals };
  }

  // 합계가 없는 영수증의 물건 줄: 이름 (단가) (수량) 금액
  function itemRows(text) {
    const out = [];
    for (const l of text.split('\n').map((x) => x.trim())) {
      if (SKIP.test(l) || TOTALWORD.test(l) || /\d{4}\s?[-./년]\s?\d{1,2}|\d{1,2}:\d{2}/.test(l)) continue;
      const all = [...l.matchAll(MONEY)], small = !all.length && l.match(/\s\d{1,2}\s+(\d{2}0)$/), hit = all[all.length - 1];
      if (!hit && !small) continue;
      const memo = nameOf(nameOf(l.slice(0, all.length ? all[0].index : small.index).replace(/[₩￦\\W\-−–\s]+$/, '')).replace(/(?:[\s_|]+[\dxX*,.\])|]{1,3})+$/, ''));
      if (!/[가-힣]{2}|[A-Za-z]{3}|[가-힣].*\d/.test(memo)) continue;
      out.push({ date: null, cat0: '', memo: memo.slice(0, 40), amount: +(hit || small)[1].replace(/\D/g, ''), type: null });
    }
    return out;
  }

  // 영수증에만 나오는 말
  const RECEIPT = /영\s?수\s?증|매출\s?전표|사업자|대표\s?자?\s?[:：]?\s?[가-힣]{2,4}|승인\s?번호|부\s*가\s*세|과세|면세|공급가|거스름|받은\s?금액|받을\s?금액|가맹점|단가|수량|감사합니다|주문\s?번호/g;
  // 사진 한 장을 어떻게 기록할지 정한다. 줄마다 날짜나 시각이 있거나 날짜 밑에 묶여 있으면 내역 목록이고,
  // 목록의 합계는 기록하지 않는다. 영수증은 합계가 있으면 합계 한 건, 없으면 물건별로 한다.
  function parseRows(text, now = new Date()) {
    const list = listRows(text, now), total = text.split('\n').some((l) => TOTALWORD.test(l) && !/과세|면세|부가/.test(l));
    const paper = new Set((text.match(RECEIPT) || []).map((x) => x.replace(/\s/g, '').slice(0, 2))).size, money = list.rows.filter((r) => r.amount || r.zero || r.raw).length;
    if (list.dated >= 2 || (paper < 2 && ((list.heads >= 1 && money) || (list.timed >= 2 && money >= 2)))) return { kind: 'list', rows: list.rows, auto: true, totals: list.totals };
    const sms = /발신|누적|잔액|결제\s?완료/.test(text), rows = sms ? [] : itemRows(text);
    // 영수증의 표시가 없고 이름과 금액만 이어지면, 날짜가 앞 사진에 있는 목록의 뒷부분이다
    const bare = list.rows.filter((r) => r.amount).length;
    if (!sms && !total && !list.dated && bare >= 2 && !/영수증|사업자|대표|승인|부가세|과세|수량|단가|감사합니다|주문|tel/i.test(text) && !/\d{1,2}:\d{2}/.test(text) && !findDate(text, now)) return { kind: 'list', rows: list.rows, auto: true };
    if (rows.length >= 2) return { kind: 'items', rows, auto: !total, discount: /할인/.test(text) };
    if (list.dated === 1 && !total && !sms && list.rows[0]?.amount) return { kind: 'list', rows: list.rows.filter((r) => r.dated), auto: true };
    return { kind: 'one', rows: [], auto: false };
  }

  // 두 번 읽은 결과를 맞춰 본다. 금액이 다르면 unsure로 표시하고 다른 값도 남긴다.
  const plain = (s) => (s || '').replace(/[^가-힣A-Za-z0-9]/g, '');
  const common = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) while (i + n < a.length && b.includes(a.slice(i, i + n + 1))) n++; return n; };
  // 글자가 조금 다르게 읽혀도 같은 내용으로 본다
  const alike = (x, y) => { const a = plain(x), b = plain(y); return !a || !b || /[가-힣]/.test(a) !== /[가-힣]/.test(b) || a.includes(b) || b.includes(a) || common(a, b) / Math.min(a.length, b.length) >= 0.6; };
  const sameDay = (a, b) => !a || !b || +a === +b;
  function crossCheck(a, b) {
    // a는 목록에 더 알맞은 설정으로 읽은 것이라 서로 다르면 a를 먼저 쓴다.
    // 순서를 지키면서 금액이나 내용이 맞는 줄끼리 짝짓고, 한쪽에만 있는 줄도 확인할 내역으로 남긴다.
    const hangul = (s) => (s.match(/[가-힣]/g) || []).length, tag = (s) => s.match(/^\d+-\d+\./)?.[0];
    const score = (r, o) => {
      if (!sameDay(r.date, o.date)) return 0;
      const close = tag(r.memo) && tag(r.memo) === tag(o.memo) ? 2 : !alike(r.memo, o.memo) ? 0 : hangul(r.memo) && hangul(o.memo) ? 2 : 0.5;
      return (r.amount && r.amount === o.amount ? 3 : 0) + close;
    };
    const n = a.length, m = b.length, T = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) { const v = score(a[i], b[j]); T[i][j] = Math.max(T[i + 1][j], T[i][j + 1], v ? v + T[i + 1][j + 1] : 0); }
    const out = [], alone = (x) => out.push({ ...x, unsure: !x.zero, alt: 0 });
    const join = (p, q) => {
      const amount = p.amount || q.amount, zero = !amount && !!(p.zero || q.zero);
      const better = !!tag(q.memo) !== !!tag(p.memo) ? !!tag(q.memo) : hangul(q.memo) !== hangul(p.memo) ? hangul(q.memo) > hangul(p.memo) : hangul(p.memo) && /[A-Za-z]/.test(q.memo) && !/[A-Za-z]/.test(p.memo);
      let memo = better ? q.memo : p.memo;
      if (/AIA/.test(p.memo + q.memo)) memo = memo.replace(/(?:4시|41|4|시)\^?(?=보험)/, 'AIA');
      out.push({ ...p, memo, date: p.date || q.date || null, type: p.type || q.type || null, cat0: hangul(p.cat0 || '') ? p.cat0 : q.cat0 || p.cat0, pay: p.pay || q.pay || '', amount, zero, raw: amount || zero ? '' : p.raw || q.raw || '', unsure: !zero && (!p.amount || q.amount !== amount), alt: p.amount && q.amount && q.amount !== amount ? q.amount : 0 });
    };
    let i = 0, j = 0;
    while (i < n && j < m) {
      const v = score(a[i], b[j]);
      if (v && T[i][j] === v + T[i + 1][j + 1]) join(a[i++], b[j++]); else if (T[i][j] === T[i + 1][j]) alone(a[i++]); else alone(b[j++]);
    }
    while (i < n) alone(a[i++]); while (j < m) alone(b[j++]);
    return out;
  }

  // 여러 사진을 이어 붙인다. 겹쳐 찍힌 줄은 over로 표시하고, 날짜가 없는 줄은 앞 사진의 날짜를 따른다.
  function joinPhotos(list) {
    const same = (a, b) => a.amount === b.amount && sameDay(a.date, b.date) && alike(a.memo, b.memo);
    const lap = (A, B) => { for (let k = Math.min(A.length, B.length); k; k--) if (B.slice(0, k).every((b, i) => same(A[A.length - k + i], b))) return k; return 0; };
    // 겹친 줄이 있는 사진끼리 먼저 잇는다. 고른 순서가 섞였거나 사이에 영수증이 있어도 된다
    const groups = list.map((rows) => rows.map((r) => ({ ...r })));
    for (let again = true; again;) {
      again = false;
      for (let i = 0; i < groups.length && !again; i++) for (let j = 0; j < groups.length; j++) {
        const k = i === j ? 0 : lap(groups[i], groups[j]); if (!k) continue;
        groups[j].slice(0, k).forEach((r) => { r.over = true; });
        groups[Math.min(i, j)] = [...groups[i], ...groups[j]]; groups.splice(Math.max(i, j), 1); again = true; break;
      }
    }
    const all = groups.flat();
    let last = null;
    for (const r of all) { if (r.date) last = r.date; else if (last) { r.date = last; r.guess = true; } }
    for (let i = all.length - 1, next = null; i >= 0; i--) { if (all[i].date) next = all[i].date; else if (next) { all[i].date = next; all[i].guess = true; } }
    return all;
  }

  // 목록 위에 적힌 그날 합계로 검산한다. 못 읽은 금액이 하나이거나 두 번 읽은 값이 달랐던 곳이 하나이면 합계로 바로잡는다.
  function reconcile(rows, totals, iso) {
    const within = (small, big) => { let i = 0; for (const c of big) if (c === small[i]) i++; return i === small.length; };
    for (const t of totals || []) {
      const day = rows.filter((r) => r.date && iso(r.date) === iso(t.date) && !r.over), gap = () => t.amount - day.reduce((s, r) => s + r.amount, 0), g = gap();
      const blank = day.filter((r) => !r.amount && !r.zero);
      if (blank.length === 1 && g > 0 && blank[0].raw && within(String(g), blank[0].raw)) blank[0].amount = g;
      else if (!blank.length && g) { const fix = day.filter((r) => r.alt && r.alt - r.amount === g); if (fix.length === 1) [fix[0].amount, fix[0].alt] = [fix[0].alt, fix[0].amount]; }
      if (day.length && !gap()) day.forEach((r) => { r.unsure = false; r.alt = 0; });
    }
    return rows;
  }

  // 이미 기록한 내역과 같은 건을 찾는다. 날짜와 금액이 같아도 내용이 다르면 다른 건으로 본다.
  // 앞 사진과 이어서 겹친 줄은 dup(체크 끔). 같은 사진 묶음에 비슷한 건이 하나 있을 뿐이면
  // 하루에 두 번 산 것일 수 있어 near(체크는 두고 알려 줌)로 한다.
  function markSaved(rows, savedOn, iso) {
    const mine = rows.filter((r) => r.amount && r.date && !r.over), S = [];
    for (const d of new Set(mine.map((r) => iso(r.date)))) S.push(...savedOn(d).map((e) => ({ ...e, d: e.d || d })));
    S.sort((x, y) => (y.at || 0) - (x.at || 0));
    S.forEach((e, i) => { const p = S[i - 1]; e.b = p && e.at && p.at - e.at <= 2 ? p.b : i; });
    const size = (e) => S.filter((x) => x.b === e.b).length, hit = (r, e) => e && !e.used && e.a === r.amount && e.d === iso(r.date) && alike(e.m, r.memo);
    for (let i = 0; i < mine.length;) {
      let best = -1, n = 0;
      S.forEach((_, j) => { let k = 0; while (i + k < mine.length && hit(mine[i + k], S[j + k]) && S[j + k].b === S[j].b) k++; if (k > n) { n = k; best = j; } });
      if (!n) { i++; continue; }
      const e = S[best], group = S.filter((x) => x.b === e.b), edge = (i === 0 && e === group[group.length - 1]) || (i === mine.length - 1 && e === group[0]);
      const sure = n > 1 || size(e) === 1 || edge || mine.length === 1;
      for (let k = 0; k < n; k++) { if (sure) { mine[i + k].dup = true; S[best + k].used = true; } else mine[i + k].near = true; }
      i += n;
    }
    return rows;
  }

  // 목록에 대고 하는 말을 반영한다. rows: [{on,t,a,d,c,m,cat0}] -> {rows, done:[바뀐 내용]}
  function listNote(text, rows, G, now = new Date()) {
    rows = rows.map((r) => ({ ...r })); const done = [], flat = (s) => s.replace(/[\s\d]/g, '');
    const KIND = { 지출: 'spend', 저축: 'save', 수입: 'income' }, NAME = { spend: '지출', save: '저축', income: '수입' }, ORD = ['첫', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
    const lcs = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) while (i + n < a.length && b.includes(a.slice(i, i + n + 1))) n++; return n; };
    const touched = new Set();
    for (const part of text.replace(/(빼고|제외하고|이고|하고)(?=\s|$)/g, '$1,').split(/[,.\n]+/)) {
      const s = flat(part); if (!s) continue;
      let hit = null, what = '';
      let setDate = null; const to2 = part.match(/(?:날짜[는를가]?\s?(?:모두\s?|다\s?|전부\s?)?)?(\d{1,2}\s?월\s?\d{1,2}\s?일|오늘|어제|그제|그저께)\s?(?:자로|날짜로|로|으로)(?=\s|$|해|바)/);
      if (to2) { const n = { 오늘: 0, 어제: 1, 그제: 2, 그저께: 2 }[to2[1]]; setDate = n === undefined ? findDate(to2[1], now) : new Date(now.getFullYear(), now.getMonth(), now.getDate() - n); }
      const nth = part.match(/(첫|두|세|네|다섯|여섯|일곱|여덟|아홉|열|\d{1,2})\s?번(?:째)?/), day = findDate(setDate ? part.replace(to2[0], ' ') : part, now), all = /전부|모두|전체|다\s/.test(part);
      if (/나머지/.test(part)) hit = rows.filter((r) => !touched.has(r));
      else if (!all) {
        if (nth) hit = [rows[(ORD.indexOf(nth[1]) + 1 || +nth[1]) - 1]].filter(Boolean);
        else if (/마지막/.test(part)) hit = rows.slice(-1);
        else if (day) hit = rows.filter((r) => r.d === G.iso(day));
        else {
          const score = rows.map((r) => { const m = flat(r.m); return m.length >= 2 ? (s.includes(m) ? 99 : lcs(m, s)) : 0; }), top = Math.max(0, ...score);
          if (top >= 3) hit = rows.filter((_, i) => score[i] === top);
          else { const c = rows.filter((r) => r.cat0 && new RegExp(r.cat0 + '(?:은|는|만|이|가|을|를|항목)').test(part)); if (c.length) hit = c; }
        }
        if (hit && !hit.length) hit = null;
      }
      const to = hit || rows; what = !hit ? `${rows.length}건 모두` : hit.length === 1 ? hit[0].m || '한 건' : `${hit.length}건`;
      const k = [...part.matchAll(/(지출|저축|수입)(?!\s?(?:이|은)?\s?(?:아니|말고))/g)].pop();
      const type = k ? KIND[k[1]] : /받은|들어온|번 돈/.test(part) ? 'income' : /쓴|나간/.test(part) ? 'spend' : null;
      if (hit && /빼|제외|삭제|지워|지우/.test(part)) { to.forEach((r) => { r.on = false; touched.add(r); }); done.push(`${what} 빼기`); continue; }
      let acted = false;
      if (setDate) { to.forEach((r) => { r.d = G.iso(setDate); r.noDate = false; }); done.push(`${what} ${setDate.getMonth() + 1}월 ${setDate.getDate()}일로`); acted = true; }
      if (type) { to.forEach((r) => { if (r.t !== type) { r.t = type; r.c = G.catOf(type, r.cat0 + ' ' + r.m); r.p = ''; } }); done.push(`${what} ${NAME[type]}으로`); acted = true; }
      // 항목 이름이 나오면 그 항목으로
      const t = to[0].t, bare = hit ? to.reduce((x, r) => x.replace(r.m, ' '), part) : part;
      const c = G.CATS[t].find((x) => x !== '기타' && x.split('·').some((w) => w.length > 1 && bare.replace(/\s/g, '').includes(w)));
      if (c && to.every((r) => r.t === t)) { to.forEach((r) => { r.c = c; }); done.push(`${what} 항목 ${c}`); acted = true; }
      if (hit && hit.length === 1) { const n = G.parseNote(bare, t, now).amount; if (n) { to[0].a = n; to[0].unsure = false; done.push(`${what} ${n.toLocaleString('ko-KR')}원으로`); acted = true; } }
      if (acted) to.forEach((r) => touched.add(r));
    }
    return { rows, done };
  }

  function findStore(lines) {
    const tidy = (s) => s.replace(/^[^가-힣A-Za-z0-9]+|[^가-힣A-Za-z0-9)]+$/g, '').replace(/\s?(?:에서)?\s?(?:사용|승인|결제)$/, '').trim().slice(0, 40);
    const good = (s) => (s.match(/[가-힣]/g) || []).length >= 2 || /[A-Za-z]{3}/.test(s);
    for (const l of lines) { const m = l.match(/(?:상호명?|가맹점명?|매장명|점포명|사용처|이용처)\s*[:：]?\s+(.+)/); if (m && good(m[1])) return tidy(m[1]); }
    const JUNK = /영수증|매출전표|고객용|전화|사업자|대표|주소|승인|주문|발신|누적|잔액|일시불|할부|결제|금액|합계|카드|체크|입금|출금|님$|\*|감사|구매|번호|(?:시|도|구|군|로|길)\s?\d|^서울|^경기|^부산|광역시|특별/;
    // 문자: 날짜와 시각 바로 뒤, 또는 "○○ 사용"
    const sms = lines.some((l) => /발신|승인.*\*|누적|잔액/.test(l));
    if (sms) for (const l of lines) {
      const m = l.match(/\d{1,2}[/.]\d{1,2}\s+\d{1,2}:\d{2}\s+(.+)/) || l.match(/^(.+?)\s?사용$/);
      if (m && good(m[1]) && !moneys(m[1]).length && !/누적|잔액/.test(m[1])) return tidy(m[1]);
    }
    for (const l of lines.slice(0, 8)) if (good(l) && !AD.test(squeeze(l)) && !/^\[/.test(l) && !JUNK.test(squeeze(l)) && !moneys(l).length) return tidy(l);
    return '';
  }

  function parseReceipt(text, now = new Date()) {
    const raw = text.split('\n').map((l) => l.trim().replace(/\s+/g, ' ')).filter(Boolean), lines = raw.map(squeeze), t = lines.join('\n');
    const list = []; const add = (n) => { if (n && !list.includes(n)) list.push(n); };
    TOTAL.forEach((re) => lines.forEach((l, i) => {
      if (!re.test(l) || NOT.test(l)) return;
      const here = moneys(l);
      // 금액이 다음 줄에 따로 있을 때
      if (here.length) add(here[here.length - 1]); else if (lines[i + 1] && !/[가-힣]{2}/.test(lines[i + 1].replace(/원/g, ''))) add(moneys(lines[i + 1])[0]);
    }));
    const rest = lines.filter((l) => !NOT.test(l)).flatMap(moneys);
    const sure = list.length > 0;
    // 합계를 못 찾으면 "원"이 붙은 금액, 그다음 가장 큰 금액
    if (!sure) { for (const l of lines) if (!NOT.test(l)) for (const m of l.matchAll(/(\d{1,3}(?:\s?[,.]\s?\d{3})+|\d{3,8})\s?원/g)) add(+m[1].replace(/\D/g, '')); }
    [...rest].sort((a, b) => b - a).forEach(add);
    const d = findDate(t, now);
    // 은행 문자인데 입금인지 출금인지 못 읽었으면 사람에게 묻는다
    const askType = /잔액/.test(t) && !/입금|출금|승인|결제|사용|일시불|이체/.test(t);
    const income = /입금/.test(t) && !/출금|승인|결제/.test(t);
    return {
      type: income ? 'income' : 'spend', amount: list[0] || 0, amounts: list.slice(0, 5), sure, askType,
      date: d, store: findStore(raw), text: t,
      pay: income ? '' : /현금영수증|현금결제|현\s?금/.test(t) && !/카드|체크/.test(t) ? 'cash' : /카드|체크|일시불|할부|페이|승인번호/.test(t) ? 'card' : /출금|이체|송금/.test(t) ? 'bank' : '',
      cancelled: /승인취소|취소승인|결제취소|환불|거래취소/.test(t),
    };
  }
  Object.assign(root, { parseReceipt, parseRows, crossCheck, joinPhotos, reconcile, markSaved, listNote });
})(typeof window === 'undefined' ? module.exports : window);
