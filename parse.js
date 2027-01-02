// 한국어 문장 -> 가계부 항목. parseText("어제 점심에 만2천원 썼어", new Date())
// 결과: [{type:'spend'|'save'|'income'|null, amount, date:'YYYY-MM-DD', cat, memo}]
(function (root) {
  const CATS = {
    spend: ['식비', '카페·간식', '교통', '쇼핑', '생활', '주거·통신', '의료', '문화·여가', '교육', '경조사·선물', '기타'],
    save: ['예금·적금', '투자', '기타'],
    income: ['급여', '용돈', '환급·이자', '기타'],
  };
  // 사용자가 항목과 결제 수단을 고칠 수 있다. CATS와 PAY는 지금 쓰는 이름이고, 처음 이름과의 짝을 NOW/BASE에 둔다
  const FIRST = JSON.parse(JSON.stringify(CATS)), PAY0 = { card: '카드', cash: '현금', bank: '계좌이체' }, PAY = { ...PAY0 };
  let NOW = {}, BASE = {}, OWN = {};
  // cats: {spend:[{n:지금 이름, k:처음 이름 또는 ''}], ...}, pays: [{id, n}]. 없으면 처음 목록
  function setLists(cats, pays) {
    for (const t in FIRST) {
      const own = Array.isArray(cats?.[t]) ? cats[t].filter((x) => x && typeof x.n === 'string' && x.n.trim() && x.n !== '기타') : null;
      const l = own || FIRST[t].filter((n) => n !== '기타').map((n) => ({ n, k: n }));
      CATS[t].splice(0, CATS[t].length, ...new Set(l.map((x) => x.n)), '기타');
      NOW[t] = Object.fromEntries(l.filter((x) => x.k).map((x) => [x.k, x.n])); BASE[t] = Object.fromEntries(l.map((x) => [x.n, x.k || '']));
      OWN[t] = l.filter((x) => x.n !== x.k).map((x) => x.n).sort((a, b) => b.length - a.length);
    }
    for (const k in PAY) delete PAY[k];
    Object.assign(PAY, Array.isArray(pays) ? Object.fromEntries(pays.filter((x) => x && x.id && x.n).map((x) => [x.id, x.n])) : PAY0);
  }
  const nowCat = (t, k) => (k === '기타' ? k : NOW[t][k] || '기타'), baseCat = (t, n) => (n in BASE[t] ? BASE[t][n] : n);
  // 사용자가 만든 항목의 이름이 문장에 들어 있으면 그 항목
  const flat = (s) => (s || '').replace(/[\s·,.!?]/g, '');
  const ownCat = (t, s) => OWN[t].find((n) => flat(s).includes(flat(n)) && flat(n).length > 1) || OWN[t].find((n) => n.includes('·') && n.split('·').some((w) => flat(w).length > 1 && flat(s).includes(flat(w)))) || '';
  setLists();
  // 사용자가 만든 결제 수단. 말할 때는 이름으로, 카드 문자(msg)에서는 카드사 이름이나 이름에 적은 카드 끝 번호로 찾는다
  function ownPay(s, msg) {
    const t = flat(s).replace(/비씨/g, 'BC').toLowerCase(), list = Object.entries(PAY).filter(([id, n]) => PAY0[id] !== n).sort((a, b) => b[1].length - a[1].length), KIND = /(?:체크|신용)?(?:카드|페이|은행|뱅크|통장|현금|이체|머니|상품권)$/;
    if (msg) for (const [id, n] of list) { const d = n.match(/\d{3,4}/); if (d && new RegExp(`(?<!\\d)${d[0]}(?!\\d)`).test(s)) return id; }
    for (const [id, n] of list) {
      const full = flat(n).replace(/비씨/g, 'BC').toLowerCase().replace(/\(?\d{3,4}\)?$/, ''), stem = full.replace(KIND, ''), esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (msg) { if (!/\d{3,4}/.test(n) && stem.length > 1 && t.includes(stem)) return id; continue; }
      if (full.length > 1 && new RegExp(esc(full) + (stem !== full ? '(?!값|대금|지갑|영수증)' : '(?:으로|로|에서|카드|결제)')).test(t)) return id;
      if (stem.length > 1 && /카드$/.test(full) && new RegExp(esc(stem) + '(?:체크|신용)?카드(?!값|대금|지갑|영수증)').test(t)) return id;
    }
    return '';
  }
  const ro = (w) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return c >= 0 && c < 11172 && c % 28 && c % 28 !== 8 ? '으로' : '로'; };
  const okPay = (id) => (id in PAY ? id : '');
  const WORDS = {
    spend: [
      ['카페·간식', /커피|카페|아메리카노|라떼|스타벅스|메가|컴포즈|이디야|투썸|간식|디저트|케이크|케익|빵|아이스크림|음료|버블티|과자|초콜릿/],
      ['경조사·선물', /축의|부의|조의|선물|결혼식|장례|돌잔치|세뱃돈|생일|기부|헌금|후원|굿네이버스|유니세프/],
      ['의료', /병원|약국|약값|치과|한의원|안과|피부과|내과|진료|영양제|건강검진/],
      ['교통', /택시|버스|지하철|교통|기차|ktx|srt|주유|기름값|자동차세|자동차검사|과태료|주차|톨비|통행료|하이패스|항공|비행기|따릉이|전기차|충전소/i],
      ['주거·통신', /월세|전세|관리비|전기세|전기요금|수도|가스비|가스요금|통신비|휴대폰 ?요금|핸드폰 ?요금|인터넷|대출|보험/],
      ['교육', /학원|등록금|수강|강의|교재|문제집|학비|책값|서점|응시료/],
      ['문화·여가', /영화|공연|콘서트|넷플릭스|유튜브|멜론|게임|노래방|여행|숙소|호텔|헬스|운동|전시|책|구독|피시방|pc방/i],
      ['식비', /식품|축산|어시장|수산|횟집|통닭|짬뽕|짜장|떡국|생수|돈까스|점심|저녁|아침|식비|밥|식당|배달|치킨|피자|김밥|라면|떡볶이|라볶이|분식|어묵|우유|계란|두부|삼겹살|고기|국수|국밥|곱창|전골|찌개|햄버거|버거|마트|홈플러스|하나로|교촌|맥도날드|롯데리아|김가네|장보기|장 ?봤|반찬|과일|회식|외식|술|맥주|소주|배민|쿠팡이츠|먹/],
      ['쇼핑', /옷|신발|가방|쇼핑|쿠팡|무신사|화장품|셔츠|바지|원피스|모자|가전|노트북|이어폰/],
      ['생활', /미용실|머리|세탁|다이소|생필품|휴지|세제|편의점|문구|gs ?25|(?:^|\s)cu(?=\s|$)|세븐일레븐|올리브영/i],
    ],
    save: [['투자', /투자|주식|펀드|etf|코인|채권/i], ['예금·적금', /적금|예금|청약|저금|저축|통장/]],
    income: [['급여', /월급|급여|보너스|상여|성과급|알바|시급|주급|연봉/], ['환급·이자', /환급|환불|이자|캐시백|배당|돌려받/], ['용돈', /용돈|세뱃돈|주심|주셨/]],
  };
  const HARD = {
    income: /받았|받음|들어왔|들어옴|벌었|벌음|입금 ?[됐되]|환급|환불|돌려받|당첨|팔았|생겼/g,
    spend: /썼|썻|쓴|씀|샀|결제|먹었|먹음|마셨|지출|구매|구입|긁|주문|시켰/g,
    save: /저축|저금|모았|투자했|적금했/g,
  };
  const SAVE_N = /적금|예금|청약|비상금|주식|펀드|etf|코인|채권|통장에/i;
  const INVEST = /주식|펀드|etf|코인|채권/i;
  const SOFT = /냈|내고|줬|주고|보냈|나갔|탔|충전|지불|계산|이체|송금|소비|들었|들어갔|봤/;
  const INC_N = /월급|급여|보너스|상여|성과급|용돈|이자|수입|장학금|캐시백|배당/;
  const NOT_DONE = /안 ?[썼했샀먹냈]|못 ?[썼했샀먹냈]|않았|않음|거야|예정|계획|려고|할까|살까|쓸까|싶/;

  const KD = { 영: 0, 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 륙: 6, 칠: 7, 팔: 8, 구: 9 };
  const U = { 십: 10, 백: 100, 천: 1000 };
  const D = '(?:\\d[\\d,]*(?:\\.\\d+)?\\s?|[일이삼사오육륙칠팔구])';
  const LOW = `(?:${D}?천\\s?)?(?:${D}?백\\s?)?(?:${D}?십\\s?)?(?:${D})?`;
  const NUM = `(?:${LOW}억\\s?)?(?:${LOW}만\\s?)?${LOW}`;

  function toNumber(s) {
    let total = 0, sec = 0, cur = null;
    for (const t of s.replace(/[,\s]/g, '').match(/\d+(?:\.\d+)?|./g) || []) {
      if (/\d/.test(t)) cur = +t;
      else if (t in KD) cur = KD[t];
      else if (U[t]) { sec += (cur === null ? 1 : cur) * U[t]; cur = null; }
      else { const u = t === '만' ? 1e4 : 1e8; total += ((sec + (cur || 0)) || 1) * u; sec = 0; cur = null; }
    }
    return Math.round(total + sec + (cur || 0));
  }

  function findAmounts(s) {
    const out = [];
    // "원"이 붙은 금액
    const won = new RegExp(`(${NUM})원(?!피스|룸|산|두)`, 'g');
    let m;
    while ((m = won.exec(s))) {
      let n = m[1];
      if (!n.trim()) continue;
      const v = toNumber(n);
      if (v > 0) out.push({ v, i: m.index, j: m.index + m[0].length });
    }
    if (out.length) return out;
    // "원"이 없는 금액: 5만, 4500, 오만
    const bare = new RegExp(`(^|[^가-힣\\d.,])(${NUM})(?=$|[^\\d가-힣]|[을를씩]|정도|저축|썼|쓰|결제|지출)`, 'g');
    while ((m = bare.exec(s))) {
      if (!m[2].trim()) { bare.lastIndex = m.index + 1; continue; }
      const t = m[2], v = toNumber(t), after = s.slice(m.index + m[0].length);
      const ok = /\d/.test(t) ? (/[만천백억]/.test(t) || v >= 100) : /[만천억]/.test(t);
      if (ok && !/^\s*(달러|불|엔|유로|위안|kg|km|g|ml|%)/i.test(after)) {
        const i = m.index + m[1].length;
        out.push({ v, i, j: i + t.length });
      }
    }
    return out;
  }

  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  // 날짜 표현을 찾아 문장에서 빼낸다
  function takeDate(s, now) {
    const y = now.getFullYear(), mo = now.getMonth(), d = now.getDate();
    const back = (n) => new Date(y, mo, d - n);
    const valid = (yy, mm, dd) => { const x = new Date(yy, mm, dd); return x.getDate() === dd ? x : null; };
    const rules = [
      [/(?:(\d{4})[년.\-/]\s?)?(\d{1,2})월\s?(\d{1,2})일(?:에|날)?/, (m) => {
        const x = valid(m[1] ? +m[1] : y, m[2] - 1, +m[3]);
        return x && !m[1] && x > now ? valid(y - 1, m[2] - 1, +m[3]) : x;
      }],
      [/(\d{4})[-.](\d{1,2})[-.](\d{1,2})/, (m) => valid(+m[1], m[2] - 1, +m[3])],
      [/(?:^|\s)(\d{1,2})\/(\d{1,2})(?=\s|$|에)에?/, (m) => {
        if (+m[1] > 12 || +m[1] < 1) return null;
        const x = valid(y, m[1] - 1, +m[2]);
        return x && x > now ? valid(y - 1, m[1] - 1, +m[2]) : x;
      }],
      [/(\d{1,3})일\s?전에?/, (m) => back(+m[1])],
      [/그끄(?:저께|제)(?:에|는)?/, () => back(3)],
      [/엊그(?:저께|제)(?:에|는)?|(?:^|\s)그(?:저께|제께|제)(?!서)(?:에|는)?/, () => back(2)],
      [/어젯|(?:어제|어저께)(?:에|는)?/, () => back(1)],
      [/오늘|방금|아까/, () => back(0)],
      [/(지난\s?주|저번\s?주|이번\s?주)?\s?([월화수목금토일])요일(?:에|날)?/, (m) => {
        const k = ('월화수목금토일'.indexOf(m[2]) + 7), t = (now.getDay() + 6) % 7;
        if (m[1] && !/이번/.test(m[1])) return back(t + 14 - k);
        return back((t - k + 14) % 7);
      }],
      [/(지난\s?달|저번\s?달)\s?(\d{1,2})일(?:에)?/, (m) => valid(y, mo - 1, +m[2])],
      [/(?:^|\s)(\d{1,2})일(?:에|날)?(?=\s|$)/, (m) => (+m[1] > d ? valid(y, mo - 1, +m[1]) : valid(y, mo, +m[1]))],
    ];
    // "지난달 3일"은 "3일"보다 먼저 봐야 한다
    for (const [re, f] of rules) {
      const m = s.match(re), x = m && f(m);
      if (x) return { date: iso(x), s: s.replace(m[0], ' ') };
    }
    return { date: null, s };
  }

  function typeOf(s) {
    if (NOT_DONE.test(s)) return null;
    let best = null, at = -1;
    for (const k in HARD) for (const m of s.matchAll(HARD[k])) if (m.index > at) { at = m.index; best = k; }
    if (best === 'spend' && INVEST.test(s) && /샀|매수|구매/.test(s)) return 'save';
    if (best) return best;
    if (/이자/.test(s) && SOFT.test(s)) return 'spend';
    if (SAVE_N.test(s)) return 'save';
    if (SOFT.test(s)) return 'spend';
    if (ownCat('spend', s) && !ownCat('income', s)) return 'spend';
    if (INC_N.test(s)) return 'income';
    if (WORDS.spend.some(([, re]) => re.test(s))) return 'spend';
    return ownCat('spend', s) ? 'spend' : null;
  }

  function catOf(type, s) {
    if (!type) return '기타';
    const own = ownCat(type, s); if (own) return own;
    const hit = WORDS[type].find(([, re]) => re.test(s));
    return nowCat(type, hit ? hit[0] : type === 'save' ? '예금·적금' : '기타');
  }

  const VERB = /(썼|썻|쓴|씀|샀|결제|먹었|먹음|마셨|지출|구매했|구입|긁|주문했|시켰|받았|받음|들어왔|들어옴|들어갔|벌었|입금|저축했|저축함|저축하|저금했|모았|투자했|냈|줬|보냈|나갔|탔|충전했|지불|계산했|이체|송금했|넣었|부었|했어|했다|했음|했습|했고|했지|생겼|들었|봤|됐)/;
  // 결제 수단. "카드값", "현금영수증", "카드지갑"은 결제 수단이 아니다.
  function payOf(s) { return ownPay(s) || okPay(payKind(s)); }
  function payKind(s) {
    const t = s.replace(/[.!?~,]/g, ' ');
    if (/(?:^|\s)\S*(?:카드|페이)(?:로|으로)(?=\s|$)|(?:^|\s)\S*카드\s?(?:결제|긁)|(?:^|\s)(?:신용|체크)?카드(?=\s|$)/.test(t)) return 'card';
    if (/(?:^|\s)현금(?:으로)?(?=\s|$|결제)/.test(t)) return 'cash';
    if (/계좌 ?이체|이체|송금/.test(t)) return 'bank';
    return '';
  }
  const batchim = (c) => { const n = c.charCodeAt(0) - 0xac00; return n >= 0 && n < 11172 && n % 28 > 0; };
  function sansPay(s) {
    const id = ownPay(s), n = id && PAY[id].replace(/\s?\(?\d{3,4}\)?$/, ''); if (n) s = s.replace(new RegExp(`(^|\\s)${n.split('').filter((c) => c !== ' ').map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s?')}(?:으로|로|에서)?(?=\\s|$)`), '$1');
    return s;
  }
  function memoOf(s) {
    // 내가 만든 결제 수단의 이름은 메모에 남기지 않는다
    s = sansPay(s);
    s = s.replace(/(^|\s)날짜(?:로|에)(?=\s|$)/g, '$1').replace(/([가-힣]{2}(?:비|값|료|세|금))(?:이?야|이?에요|예요|입니다)(?=[\s.!]*$)/, '$1');
    const w = s.replace(/[.!?~,]+/g, ' ').split(/\s+/).filter((t) => t && !/^(?:(?:신용|체크)?카드(?:로)?|현금(?:으로)?)$/.test(t) && !VERB.test(t) && !/^(을|를|이|가|에|은|는|으로|로|총|약|한|정도|나|내가|나는|그리고|또|돈|돈을|이야|이에요|예요|입니다)$/.test(t));
    if (!w.length) return '';
    let t = w[w.length - 1].replace(/^(월급|용돈|이자|보너스|급여)[이가]$/, '$1').replace(/(에서|으로|한테)$/, '');
    const c = t.slice(-1), p = t.slice(-2, -1);
    if (t.length > 1 && (c === '에' || (/[을은]/.test(c) && batchim(p)) || (/[를는]/.test(c) && !batchim(p)))) t = t.slice(0, -1);
    w[w.length - 1] = t;
    return w.join(' ').replace(/(\S(?:카드|페이))로(?=\s|$)/g, '$1').slice(0, 60);
  }

  function clauses(text) {
    return text
      .replace(/(원)\s*(?:이랑|랑|하고|과|와)\s+/g, '$1\n')
      .replace(/,(?!\d{3})/g, '\n')
      .replace(/\s그리고\s/g, '\n')
      .replace(/([가-힣]*(?:했|썼|샀|왔|냈|았|었|됐|줬|갔|탔|켰|셨)고)\s+/g, '$1\n')
      .split('\n').map((x) => x.trim()).filter(Boolean);
  }

  function parseText(text, now = new Date()) {
    const out = [];
    let pend = '', date = null;
    for (const raw of clauses(text)) {
      const t = takeDate(raw, now);
      if (t.date) date = t.date;
      const s = (pend + ' ' + t.s).trim();
      const all = findAmounts(s);
      if (!all.length) {
        if (out.length && !pend) { const e = out[out.length - 1]; e.src += ' ' + t.s; } else pend = s;
        continue;
      }
      pend = '';
      // "5만원짜리를 3만원에"는 3만원, "10만원 중에 3만원"은 3만원
      const real = all.filter((a) => !/^\s?(짜리|중|에서)/.test(s.slice(a.j)));
      const a = (real.length ? real : all).slice(-1)[0];
      const rest = s.slice(0, a.i) + ' ' + s.slice(a.j).replace(/^(어치|짜리|정도|씩|으로|[을를이에만])(?=\s|$)/, '');
      out.push({ amount: a.v, date, src: rest, memoSrc: rest });
    }
    for (let i = out.length - 1; i >= 0; i--) {
      const e = out[i];
      e.type = typeOf(sansPay(e.src));
      e.pay = payOf(e.src) || (out[i + 1] && !VERB.test(e.src) ? out[i + 1].pay : '');
      // "커피 4500원이랑 점심 9000원 썼어": 동사 없는 앞 항목은 뒤 항목의 분류를 따른다
      if (!e.type && out[i + 1] && !NOT_DONE.test(e.src)) e.type = out[i + 1].type;
    }
    return out.map((e) => ({ type: e.type, amount: e.amount, date: e.date || iso(now), cat: catOf(e.type, sansPay(e.src)), memo: memoOf(e.memoSrc), pay: e.type === 'spend' ? e.pay : '', src: e.src }));
  }

  // 사진 내용을 보완하는 말. 말에 나온 것만 채우고 나머지는 null로 둔다.
  // "친구들이랑 저녁, 현금으로 냈어" -> {pay:'cash', memo:'친구들이랑 저녁', cat:'식비', type:'spend', ...}
  const COUNT = { 두: 2, 둘: 2, 세: 3, 셋: 3, 네: 4, 넷: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8 };
  const FILL = /^(?:이거|이건|이게|그거|그건|여기|거|거야|거예요|거에요|거였어|건데|것|금액은?|날짜는?|가격은?|결제는?|항목은?|메모는?|해|해줘|바꿔|바꿔줘|줘|추가해줘|기록해줘|넣어줘|적어줘|산|쓴|먹은|마신|낸|간|했던|실제로|실제로는|사실|내|나|나는|내가|넣은|넣었어|냈어|썼어|그리고|근데|으로|로|만)$/;
  function parseNote(text, type, now = new Date()) {
    // "현금 아니고 카드야"에서는 앞의 것을 버린다
    let s = text.replace(/\S+\s?(?:아니고|아니라|아니야|말고)(?=\s|,|$)/g, ' ').replace(/[,.!?~]+(?=\s|$)/g, ' ')
      .replace(/(카드|현금|이체)(?:이야|야|예요|이에요|에요|임|였어|했어)(?=\s|$)/g, '$1').replace(/원(?:이야|이에요|이었어|이고)(?=\s|$)/g, '원 ');
    // "그 날짜에 해당되는 수입으로 잡아 달라고"처럼 분류를 시키는 말은 메모로 남기지 않는다
    const KIND = { 지출: 'spend', 저축: 'save', 수입: 'income' };
    const order = s.match(/(지출|저축|수입)(?:으로|로|에)?\s?(?:(?:좀|다시)\s?)?(?:잡아|해|바꿔|바꾸|기록|처리|넣어|정리|분류|입력|이야|이에요|입니다|임|야)\S*(?:\s?(?:줘|주세요|달라고|달라|줄래|주라))*(?:\s?해)?/);
    if (order) { s = s.replace(order[0], ' '); if (/날짜|왼쪽|오른쪽|해당|부분|사진|화면|파일/.test(s)) s = s.replace(/[^\s\d]+/g, (w) => (takeDate(w, now).date || /원$|^[월일년]$/.test(w) ? w : ' ')); }
    const o = { type: null, amount: null, share: 0, date: null, cat: null, pay: '', memo: '', text };
    const who = s.match(/(?<![가-힣\d])(\d{1,2}(?=\s?(?:명|사람|인|이서))|두|둘|세|셋|네|넷|다섯|여섯|일곱|여덟)\s?(?:명|사람|인)?(?:이서|이|으로|이랑)?\s?((?:[^\s\d]+\s){0,2}?)(?:나눠|나눴|나누|더치)\S*/), half = s.match(/반반\S*|절반\S*|반만/);
    if (who || half) { const n = who ? COUNT[who[1]] || +who[1] : 2; if (n >= 2 && n <= 50) { o.share = n; s = s.replace((who || half)[0], who ? ` ${who[2].replace(/똑같이/, '')} ` : ' '); } }
    const d = takeDate(s, now); o.date = d.date; s = d.s;
    const all = findAmounts(s), real = all.filter((a) => !/^\s?(?:짜리|중|에서)/.test(s.slice(a.j))), a = (real.length ? real : all).slice(-1)[0];
    // "5만원 중에 3만원"이면 앞 금액도 메모에서 뺀다
    if (a) { o.amount = a.v; s = (all.length > 1 ? s.slice(0, all[0].i) + ' ' + s.slice(all[0].j, a.i).replace(/^\s?(?:중에서|중에|중|에서|짜리를|짜리)/, '') : s.slice(0, a.i)) + ' ' + s.slice(a.j).replace(/^(?:어치|짜리|정도|씩|으로|[을를이에만])(?=\s|$)/, ''); }
    // "셋이서 나눠서 2만원 냈어"의 2만원은 이미 나눈 금액이다
    if (o.amount && !/총|전체|전부|합쳐|합해/.test(text)) o.share = 0;
    o.type = (order && KIND[order[1]]) || typeOf(s) || (/적금|예금|저축|저금|청약/.test(s) ? 'save' : null); o.pay = payOf(s);
    const t = o.type || type, names = CATS[t].flatMap((c) => c.split('·').filter((w) => w.length > 1).map((w) => [w, c]));
    const said = names.find(([w]) => s.includes(w)), guess = catOf(t, s);
    o.cat = said ? said[1] : guess !== '기타' && (ownCat(t, s) || WORDS[t].some(([, re]) => re.test(s))) ? guess : null;
    const only = new RegExp(`^(?:${names.map(([w]) => w).join('|')})비?(로|으로|야|이야)?$`);
    const left = s.split(/\s+/).filter((w) => w && !FILL.test(w) && !/^계좌이체/.test(w));
    // "교통비로"처럼 항목을 바꾸라는 말은 메모에 넣지 않는다
    o.memo = memoOf(left.filter((w) => { const m = said && w.match(only); return !(m && (m[1] || left.length === 1)); }).join(' '));
    return o;
  }

  // 가계부의 한 달은 start일부터 다음 달 start-1일까지이고, 시작하는 달의 이름을 쓴다.
  // start가 17이면 1월 16일 -> '2026-12', 1월 17일 -> '2027-01'. start는 모든 달에 있는 1~28.
  const START_DAY = 17;
  function periodOf(date, start = START_DAY) {
    const [y, m, d] = date.split('-').map(Number);
    return iso(new Date(y, m - 1 - (d < start ? 1 : 0), 1)).slice(0, 7);
  }
  function periodRange(p, start = START_DAY) {
    const [y, m] = p.split('-').map(Number);
    return [iso(new Date(y, m - 1, start)), iso(new Date(y, m, start - 1))];
  }

  const day = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = day(s); d.setDate(d.getDate() + n); return iso(d); };
  // 매달 n일 중에서 after 다음 날부터 until까지의 날짜. 31일이 없는 달은 말일로 한다.
  function dueDates(n, after, until) {
    const out = [], a = day(after);
    for (let i = 0; i < 1200; i++) {
      const last = new Date(a.getFullYear(), a.getMonth() + i + 1, 0);
      const d = iso(new Date(last.getFullYear(), last.getMonth(), Math.min(n, last.getDate())));
      if (d > until) break;
      if (d > after) out.push(d);
    }
    return out;
  }
  // 지난달 기간의 시작과, 비교할 마지막 날. today가 이번 기간 안이면 같은 날수까지만 센다.
  function prevRange(p, start, today, whole) {
    const [a, b] = periodRange(p, start), [y, m] = p.split('-').map(Number);
    const [pa, pb] = periodRange(iso(new Date(y, m - 2, 1)).slice(0, 7), start);
    if (whole || today < a || today >= b) return [pa, pb];
    const e = addDays(pa, Math.round((day(today) - day(a)) / 864e5));
    return [pa, e < pb ? e : pb];
  }

  // "1월 1일, 12월 31일 내용 지워 줘" -> 지울 내역 고르기. 지우라는 말이 아니면 null
  // 바로 지우지 않고, 고른 내역을 화면에서 확인하게 하는 데 쓴다.
  function parsePick(text, entries, now = new Date(), period = periodOf) {
    let s = ' ' + text.trim() + ' ';
    if (!/삭제|지워|지우(?!개)|없애/.test(s) || /중복|겹[치친쳐]/.test(s) || /샀|썼|냈|먹었|탔|결제했|받았|들어왔|넣었/.test(s)) return null;
    if (/\d\s?원/.test(s) && !/(?:삭제|지워|지우|없애)[가-힣\s]*[.!?]?\s*$/.test(s)) return null;
    const cut = (re, f) => { s = s.replace(re, (...a) => { const r = f(...a); return r === undefined ? ' ' : r; }); };
    const day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()), days = new Set(), months2 = new Set();
    let mon = null, year = null;
    const near = (m, d, y) => { const c = (y ? [y] : [-1, 0, 1].map((k) => now.getFullYear() + k)).map((x) => new Date(x, m - 1, d)).filter((x) => x.getMonth() === m - 1 && x.getDate() === d); return c.sort((a, b) => Math.abs(a - day0) - Math.abs(b - day0))[0] || null; };
    const AGO = { 오늘: 0, 어제: 1, 그제: 2, 그저께: 2, 엊그제: 2 }, at = [];
    // 날짜를 차례로 찾는다. "12월 29일, 30일"처럼 달을 한 번만 말해도 된다
    const RE = /(?:(20\d\d)\s?[년.\-/]\s?)?(\d{1,2})\s?(?:월|[./-])\s?(\d{1,2})\s?일?(?!\d|\s?(?:원|건|번))|(?<![\d,])(\d{1,2})\s?일(?!\d)|(오늘|어제|엊그제|그제|그저께)|(?:(20\d\d)\s?년\s?)?(\d{1,2})\s?월(?!\s?\d{1,2}\s?일)/g;
    s = s.replace(RE, (x, y, m, d, only, word, y2, whole) => {
      let hit = null;
      if (word) hit = addDate(day0, -AGO[word]);
      else if (whole) { const y3 = +y2 || near(+whole, 15)?.getFullYear(); if (+whole >= 1 && +whole <= 12 && y3) months2.add(`${y3}-${String(+whole).padStart(2, '0')}`); return ' '; }
      else { if (m) { mon = +m; year = +y || null; } if (mon) hit = near(mon, +(d || only), year); else if (only) hit = near(now.getMonth() + 1, +only); }
      if (!hit) return x;
      at.push(hit); return ` @${at.length - 1}@ `;
    });
    cut(/@(\d+)@\s*(?:부터|에서|~|-)\s*@(\d+)@\s*(?:까지)?/g, (_, a, b) => { let [x, y] = [at[a], at[b]]; if (x > y) { if (y.getMonth() < x.getMonth() && x - y > 200 * 864e5) y = new Date(y.getFullYear() + 1, y.getMonth(), y.getDate()); else [x, y] = [y, x]; } for (let d = x; d <= y; d = addDate(d, 1)) days.add(iso(d)); });
    cut(/@(\d+)@/g, (_, a) => { days.add(iso(at[a])); });
    const back = (n) => { const [y, m] = period(iso(day0)).split('-').map(Number); return iso(new Date(y, m - 1 - n, 1)).slice(0, 7); }, years = new Set();
    cut(/(지지난|저저번)\s?달/g, () => { months2.add(back(2)); }); cut(/(지난|저번)\s?달/g, () => { months2.add(back(1)); });
    cut(/올해|금년/g, () => { years.add(String(now.getFullYear())); }); cut(/작년|지난해/g, () => { years.add(String(now.getFullYear() - 1)); });
    cut(/(이번|지난|저번)\s?주(?![가-힣])/g, (_, w) => { const mon0 = addDate(day0, -((day0.getDay() + 6) % 7) - (w === '이번' ? 0 : 7)); for (let i = 0; i < 7; i++) days.add(iso(addDate(mon0, i))); });
    if (/이번\s?달|이\s?달/.test(s)) months2.add(period(iso(day0)));
    cut(/이번\s?달|이\s?달/g, () => {});
    const sums = []; cut(/(\d[\d,]*)\s?원(?:짜리)?/g, (_, n) => { sums.push(+n.replace(/,/g, '')); });
    const KIND = { 지출: 'spend', 저축: 'save', 수입: 'income' }, types = []; cut(/(지출|저축|수입)(?=\s|내|만|은|는|을|를|이|과|,)/g, (_, k) => { types.push(KIND[k]); });
    const all = /모두|전부|전체|싹|다\s/.test(s);
    const STOP = /^(?:내용|내역|기록|항목|것|거|모두|전부|전체|다|싹|한꺼번에|한번에|한|번에|좀|줘|주세요|줄래|그리고|및|또|날짜|날|있는|해당|해당하는|해당되는|부분|선택|선택해서|선택한|싶어|싶다|해|해줘|해주세요|하기|하고|부터|까지|에서|랑|이랑|과|와|의|에|은|는|을|를|만|일)$/;
    const words = s.replace(/\S*(?:삭제|지워|지우|없애)[가-힣]*/g, ' ').split(/[\s,.!?~]+/).map((w) => w.trim()).filter((w) => w && !STOP.test(w))
      .map((w) => w.replace(/(?:이랑|하고|에서|으로)$/, '').replace(/(?<=.{2})(?:들|[은는을를이가의에과와랑도만])+$/, '')).filter((w) => w && !STOP.test(w) && !/^(?:내용|내역|기록|항목)/.test(w));
    const flat = (x) => (x || '').replace(/\s/g, '').toLowerCase(), some = days.size || months2.size || years.size || sums.length || types.length || words.length;
    const ids = !some && !all ? [] : entries.filter((e) => (some || period(e.d) === period(iso(day0)))
      && (!(days.size || months2.size || years.size) || days.has(e.d) || months2.has(period(e.d)) || years.has(e.d.slice(0, 4))) && (!sums.length || sums.includes(e.a)) && (!types.length || types.includes(e.t))
      && (!words.length || words.some((w) => flat(e.m).includes(flat(w)) || flat(e.c).split('·').includes(flat(w))))).map((e) => e.id);
    return { ids, asked: !!(some || all), words, types, sums, days: [...days].sort(), months: [...months2].sort(), years: [...years] };
  }
  // "스타벅스 내역 보여 줘", "12월 지출 총액 알려 줘" -> 모아 볼 내역. 묻는 말이 아니면 null
  // sure가 거짓이면 묻는 말 없이 사용처만 말한 것이다
  function parseFind(text, entries, now = new Date(), period = periodOf) {
    const ASK = /보여|찾아|알려|얼마|조회|검색|모아\s?[보줘]|총액|총합|합계|내역|목록|어디(?:에|서)/;
    if (/삭제|지워|지우(?!개)|없애|중복|겹[치친쳐]/.test(text) || (/\d\s?원/.test(text) && !/(?:보여|찾아|알려|조회|검색)[가-힣\s]*[?.!]?\s*$/.test(text))) return null;
    const sure = ASK.test(text);
    const s = (' ' + text + ' ').replace(/(지출|저축|수입)(?:\s?(?:했|한|하)[가-힣]*|액)/g, '$1 ').replace(/(?:벌었|벌은|번\s?돈|들어온)[가-힣]*/g, ' 수입 ').replace(/(?:모았|모은)[가-힣]*/g, ' 저축 ')
      .replace(/(?:썼|쓴\s|소비|사용(?:한|했))[가-힣]*/g, ' 지출 ').replace(/지출\s*처|사용\s*처/g, ' ')
      .replace(/(\d\s?월|[가-힣]\s?달|올해|작년)\s?(?:달|쯤|경|분|치|중|동안)(?=[\s에의은는을]|$)/g, '$1 ')
      .replace(/(?:보여|찾아|알려|조회|검색|모아)[가-힣]*(?:\s?(?:줘|주세요|줄래|봐|볼래|보자))?|얼마[가-힣]*|총액|총합|합계|총(?=\s)|금액|내역서?|목록|기록|어디[가-힣]*|돈(?=[\s을은이])|까지|에서|했지|했어|했니|이지|이야|인지|궁금[가-힣]*|[?!.]/g, ' ')
      .replace(/(?:^|\s)(?:이|은|는|을|를|의|에|도|만|나|나는|내가|내|좀|다|모두|전부|전체|씩|정도|쯤|줘|봐|해|해줘|해주세요)(?=\s|$)/g, ' ').replace(/(?:^|\s)(?:은|는|을|를|의|에|도|만)(?=\s|$)/g, ' ');
    const p = parsePick(s + ' 지워', entries, now, period); if (!p) return null;
    if (sure ? !p.asked : !p.words.length || !p.ids.length || /\d/.test(s)) return null;
    return { ...p, sure };
  }
  const addDate = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

  // 다른 앱의 지출 목록에 섞여 있는 저축. 찾은 돈, 이자, 보험, 이름이 비슷한 가게는 뺀다
  const isSaving = (s) => /펀드|적금|예금(?!주)|청약|주식(?!회사)|etf|저축(?!은행)/i.test(s) && !/이자|해지|만기|환매|배당|수수료|대출|보험|크라우드/.test(s);
  // 지출 추이에서 줄일 만한 곳을 찾는다. 고정비, 의료, 경조사, 교육은 권하지 않고, 어쩌다 한 번 쓴 큰돈은 뺀다.
  // opt: {month, today, start, budgets} -> {month, hist, until, tips:[{kind, name, now, was, n, budget, save, ids}], fixed:{sum, ids}, once:{sum, ids}, total, etc}
  function findCuts(entries, { month, today, start = START_DAY, budgets = {} }) {
    const spend = entries.filter((e) => e.t === 'spend'), prev = (p, n = 1) => { const [y, m] = p.split('-').map(Number); return iso(new Date(y, m - 1 - n, 1)).slice(0, 7); };
    const diff = (a, b) => Math.round((day(b) - day(a)) / 864e5), inside = (p, until) => { const [a, b] = periodRange(p, start), z = until && until < b ? until : b; return spend.filter((e) => e.d >= a && e.d <= z); };
    let [a, b] = periodRange(month, start), live = today >= a && today < b;
    // 달이 막 시작해 볼 것이 적으면 지난달 전체로 본다
    if (live && (diff(a, today) < 6 || inside(month, today).length < 5) && inside(prev(month)).length >= 5) { month = prev(month); [a, b] = periodRange(month, start); live = false; }
    const until = live ? today : b, len = diff(a, b) + 1, gone = diff(a, until) + 1, now = inside(month, until), first = spend.reduce((m, e) => (e.d < m ? e.d : m), '9999');
    // 기록을 시작한 달처럼 앞부분이 빈 달은 비교에 쓰지 않는다
    const past = [1, 2, 3].map((n) => prev(month, n)).filter((p) => { const [x] = periodRange(p, start); return first <= addDays(x, 4) && inside(p).length >= 5; }).map((p) => { const [x, z] = periodRange(p, start), u = live ? addDays(x, gone - 1) : z; return inside(p, u); });
    const B = (e) => baseCat('spend', e.c), SKIP = ['의료', '경조사·선물', '교육'], flat = (s) => (s || '').replace(/[\s\d\-.]/g, '');
    const isFixed = (e) => B(e) === '주거·통신' || /^efix/.test(e.id) || /보험|월세|관리비|통신비|대출|회비|정기결제/.test(e.m || ''), old = new Set(past.flat().map((e) => flat(e.m)));
    const isOnce = (e) => e.a >= 100000 && ['쇼핑', '생활', '문화·여가', '기타', '교통', ''].includes(B(e)) && !old.has(flat(e.m));
    const sum = (xs) => xs.reduce((n, e) => n + e.a, 0), ids = (xs) => xs.map((e) => e.id), fixed = now.filter(isFixed), once = now.filter((e) => !isFixed(e) && !SKIP.includes(B(e)) && isOnce(e));
    const use = now.filter((e) => !isFixed(e) && !SKIP.includes(B(e)) && !isOnce(e)), cats = [...new Set(use.map((e) => e.c))], found = [], won100 = (n) => Math.round(n / 100) * 100;
    for (const c of cats) {
      const xs = use.filter((e) => e.c === c), n = sum(xs), limit = budgets[c];
      if (past.length) { const was = Math.round(sum(past.flat().filter((e) => e.c === c && !isFixed(e))) / past.length), up = n - was; if (up >= 10000 && up >= was * .2) found.push({ kind: 'up', cat: c, name: c, now: n, was, save: won100(up), ids: ids(xs) }); }
      if (limit > 0) { const all = sum(now.filter((e) => e.c === c)), guess = live && gone >= 7 ? Math.round(all / gone * len) : all; if (all > limit || guess >= limit * 1.1) found.push({ kind: all > limit ? 'over' : 'pace', cat: c, name: c, now: all, budget: limit, save: won100(Math.max(all, guess) - limit), ids: ids(now.filter((e) => e.c === c)) }); }
    }
    // 한 번은 적지만 자주 써서 모인 돈
    const often = (name, xs, min, cat) => { if (xs.length >= min && sum(xs) >= 20000) { const one = sum(xs) / xs.length, k = Math.max(1, Math.round(xs.length / 4)); found.push({ kind: 'often', cat, name, now: sum(xs), n: xs.length, less: k, save: won100(one * k), ids: ids(xs) }); } };
    const small = use.filter((e) => e.a <= 30000);
    for (const c of ['카페·간식', '쇼핑', '생활', '문화·여가'].map((k) => NOW.spend[k]).filter(Boolean)) often(c, small.filter((e) => e.c === c), 6, c);
    often('택시', small.filter((e) => /택시/.test(e.m || '')), 4, nowCat('spend', '교통')); often('배달', small.filter((e) => /배달|배민|요기요|쿠팡이츠|치킨|피자/.test(e.m || '')), 4, nowCat('spend', '식비'));
    // 비교할 달이 없으면 많이 쓴 항목을 알려 준다
    if (!past.length) for (const c of cats) { const xs = use.filter((e) => e.c === c); if (c !== '기타' && sum(xs) >= 30000) found.push({ kind: 'big', cat: c, name: c, now: sum(xs), n: xs.length, save: won100(sum(xs) * .1), ids: ids(xs) }); }
    // 같은 항목은 한 가지만. 늘어난 것과 예산을 먼저, 많이 줄일 수 있는 것부터
    const rank = { over: 0, pace: 0, up: 0, often: 1, big: 2 }, tips = [];
    for (const t of found.sort((x, y) => rank[x.kind] - rank[y.kind] || y.save - x.save)) if (tips.length < 3 && !tips.some((x) => x.cat === t.cat)) tips.push(t);
    tips.sort((x, y) => y.save - x.save);
    const etc = sum(now.filter((e) => e.c === '기타')), all = sum(now);
    return { month, live, until, hist: past.length, count: now.length, tips, total: sum(tips.map((t) => ({ a: t.save }))), fixed: { sum: sum(fixed), ids: ids(fixed) }, once: { sum: sum(once), ids: ids(once) }, etc: all && etc / all >= .3 ? etc : 0 };
  }
  // 즐겨찾기로 넣으려는 것이 이미 기록되어 있는지 찾는다. 한 기록은 한 번만 짝짓는다(taken)
  // 직접 쓴 기록: 금액이 같고 3일 안이거나, 이름이 비슷하고 7일 안. 즐겨찾기가 넣은 기록: 이름과 금액이 모두 같을 때만
  function findSame(x, entries, taken = new Set()) {
    const name = (s) => (s || '').replace(/^\s*\d{1,2}\s*[-−–.]\s*\d*\s*[.)]?\s*/, '').replace(/예상|예정|\d+(?:차|회|월)|[\s.,·()_-]/g, ''), far = (e) => Math.abs(day(e.d) - day(x.d)) / 864e5, nx = name(x.m);
    const near = entries.filter((e) => e.t === x.t && !taken.has(e.id) && far(e) < 7.5).sort((a, b) => far(a) - far(b));
    const like = (e) => { const n = name(e.m); return nx.length > 1 && n.length > 1 && (n === nx || (Math.min(n.length, nx.length) > 2 && (n.includes(nx) || nx.includes(n)))); };
    const hit = near.find((e) => (/^efix/.test(e.id) ? name(e.m) === nx && e.a === x.a : like(e) && e.a === x.a)) || near.find((e) => !/^efix/.test(e.id) && (like(e) || (e.a === x.a && far(e) < 3.5)));
    if (hit) taken.add(hit.id);
    return hit || null;
  }
  // 방금 쓴 지출이 즐겨찾기로 미리 넣어 둔 예정을 낸 것인지 찾는다. 묻기만 하고 저절로 바꾸지 않으므로 이름은 넉넉히 본다
  // 이름이 통하고(보험료-하늘보험) 금액이 절반~두 배이며 10일 안이거나, 금액이 같고 3일 안
  function findPlan(x, plans, taken = new Set()) {
    const name = (s) => (s || '').replace(/^\s*\d{1,2}\s*[-−–.]\s*\d*\s*[.)]?\s*/, '').replace(/예상|예정|\d+(?:차|회|월)|[\s.,·()_-]/g, '').replace(/(?:납부|결제|이체)$/, '').replace(/[료비금]$/, ''), nx = name(x.m), far = (e) => Math.abs(day(e.d) - day(x.d)) / 864e5;
    const like = (e) => { const n = name(e.m); return n.length > 1 && nx.length > 1 && (n.includes(nx) || nx.includes(n)) && far(e) < 10.5 && x.a >= e.a / 2 && x.a <= e.a * 2; };
    const gap = (e) => Math.abs(e.a - x.a) / e.a + far(e) / 100, free = plans.filter((e) => e.t === x.t && !taken.has(e.id)).sort((a, b) => gap(a) - gap(b));
    const hit = free.find(like) || (x.a >= 10000 && free.find((e) => e.a === x.a && far(e) < 3.5));
    if (hit) taken.add(hit.id);
    return hit || null;
  }
  root.Gagyebu = { findPlan, findSame, findCuts, isSaving, parseNote, parsePick, parseFind, dueDates, prevRange, addDays, parseText, catOf, CATS, PAY, setLists, nowCat, ownCat, ownPay, okPay, ro, iso, periodOf, periodRange, START_DAY };
})(typeof window === 'undefined' ? module.exports : window);
