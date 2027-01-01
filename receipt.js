// 사진에서 읽은 글자 -> 가계부 항목 후보. 글자가 조금 틀리거나 띄어쓰기가 섞여도 찾는다.
// parseReceipt(text, now) -> {type, amount, amounts:[...], date, store, pay, cancelled}
(function (root) {
  const squeeze = (s) => s.replace(/([가-힣])\s+(?=[가-힣])/g, '$1');
  const MONEY = /(?<![\d*.,\-/:])(\d{1,3}(?:\s?[,.]\s?\d{3})+|\d{3,8}(?=\s?원))(?!\d|[-:/]\d|\s?[,.]\s?\d)/g;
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
    for (const l of lines.slice(0, 8)) if (good(l) && !/^\[/.test(l) && !JUNK.test(squeeze(l)) && !moneys(l).length) return tidy(l);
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
  root.parseReceipt = parseReceipt;
})(typeof window === 'undefined' ? module.exports : window);
