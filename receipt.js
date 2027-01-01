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

  // 줄마다 날짜가 있는 목록(다른 가계부나 은행 화면)
  function datedRows(text, now) {
    const out = []; let last = null;
    for (const l0 of text.split('\n')) {
      const l = l0.trim(), m = l.match(/^[^\d가-힣A-Za-z]*((?:(?:20)?\d\d\s?[-./년]\s?)?\d{1,2}\s?[-./월]\s?\d{1,2}일?)(?=\D|$)/);
      const d = m && findDate(m[1].replace(/^(\d{1,2})\s?[-.]\s?(\d{1,2})일?$/, '$1/$2'), now);
      let rest = d ? l.slice(m[0].length) : l;
      rest = rest.replace(/^\s*\(?[월화수목금토일](?:요일)?\)?(?=[\s|_])/, '').replace(/^\s*\d{1,2}:\d{2}(?::\d{2})?/, '');
      const hit = [...rest.matchAll(MONEY)][0];
      const broken = !hit && d && /\d[\d,. ]{3,}원?$/.test(rest);
      if ((!hit && !broken) || SKIP.test(rest.replace(/카드|현금|승인/g, '')) || TOTALWORD.test(rest)) continue;
      if (!d && !last) continue;
      if (d) last = d;
      const i = hit ? hit.index : rest.search(/\S*\d[\d,. ]{3,}원?$/);
      const head = rest.slice(0, i).replace(/[₩￦\\W+\-−–\s]+$/, '');
      const parts = head.split(/\s*[、_。，|·]+\s*|\s{2,}/).map(nameOf).filter(Boolean);
      if (parts.length === 1) { const w = parts[0].match(/^(기타|월급|급여|식비|교통비?|생활비?|쇼핑|카페|의료비?|용돈|저축|이자|문화|교육비?|통신비?|주거|경조사|부수입|상여금?|보너스)\s(.+)/); if (w) parts.splice(0, 1, w[1], w[2]); }
      const memo = (parts.length > 1 ? parts.slice(1) : parts).join(' ').replace(/([가-힣])\s(?=[가-힣]$)/g, '$1');
      if (!memo && !d) continue;
      out.push({ date: d || last, dated: !!d, cat0: parts.length > 1 ? parts[0] : '', memo: memo.slice(0, 40), amount: hit ? +hit[1].replace(/\D/g, '') : 0, type: hit ? signOf(rest, hit.index) : null });
    }
    return out.filter((r) => r.dated).length ? out : [];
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

  // 사진 한 장을 어떻게 기록할지: 날짜가 줄마다 있으면 목록, 합계가 있으면 한 건, 없으면 항목별
  function parseRows(text, now = new Date()) {
    const dated = datedRows(text, now), total = text.split('\n').some((l) => TOTALWORD.test(l) && !/과세|면세|부가/.test(l));
    if (dated.filter((r) => r.dated).length >= 2) return { kind: 'list', rows: dated, auto: true };
    const sms = /발신|누적|잔액|결제\s?완료/.test(text), rows = sms ? [] : itemRows(text);
    if (rows.length >= 2) return { kind: 'items', rows, auto: !total, discount: /할인/.test(text) };
    if (dated.length === 1 && !total && !sms) return { kind: 'list', rows: dated, auto: true };
    return { kind: 'one', rows: [], auto: false };
  }

  // 두 번 읽은 결과를 맞춰 본다. 금액이 다르면 unsure로 표시하고 다른 값도 남긴다.
  function crossCheck(a, b) {
    if (b.length > a.length) [a, b] = [b, a];
    const same = a.length === b.length;
    return a.map((r, i) => {
      const o = same ? b[i] : b.find((x) => x.memo === r.memo && +x.date === +r.date) || b.find((x) => x.amount === r.amount && +x.date === +r.date);
      const amount = r.amount || o?.amount || 0;
      return { ...r, amount, unsure: !r.amount || !o || o.amount !== amount, alt: o?.amount && o.amount !== amount ? o.amount : 0 };
    });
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
      const nth = part.match(/(첫|두|세|네|다섯|여섯|일곱|여덟|아홉|열|\d{1,2})\s?번(?:째)?/), day = findDate(part, now), all = /전부|모두|전체|다\s/.test(part);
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
  Object.assign(root, { parseReceipt, parseRows, crossCheck, listNote });
})(typeof window === 'undefined' ? module.exports : window);
