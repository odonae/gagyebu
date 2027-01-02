// 설치형 앱에만 들어가는 부분: 오프라인 실행, 설치 안내, 마이크 버튼
{
  const $ = (i) => document.getElementById(i);
  const VERSION = '4.5', DAY = '2027년 1월 2일';
  if ('serviceWorker' in navigator) {
    const sw = navigator.serviceWorker, main = document.querySelector('main');
    let had = !!sw.controller, changed = false, regd;
    const apply = () => { try { sessionStorage.setItem('gagyebu-updated', '1'); } catch {} location.reload(); };
    const reg = sw.register('sw.js'); reg.then((r) => {
      regd = r;
      const check = () => r.update().catch(() => {});
      check();
      document.addEventListener('visibilitychange', () => document.hidden || check());
    }).catch(() => {});
    // 쓰던 중에 화면이 바뀌지 않도록, 새 버전은 사람이 눌렀을 때 적용한다
    sw.addEventListener('controllerchange', () => {
      if (!had) { had = true; return; }
      changed = true;
      if ($('newver')) return;
      const b = document.createElement('button');
      b.type = 'button'; b.id = 'newver'; b.className = 'main'; b.textContent = '새 버전이 있습니다. 눌러서 적용';
      b.onclick = apply;
      main.prepend(b);
    });

    // 업데이트 버튼: 새 버전을 찾아 받고, 바로 적용한다
    const box = document.createElement('section');
    box.id = 'update';
    box.innerHTML = '<h2>앱 업데이트</h2><p></p><button type="button" class="main">최신 버전으로 업데이트</button><p role="status" hidden></p>';
    const [, info, go, out] = box.children, say = (t) => { out.textContent = t; out.hidden = !t; };
    info.textContent = `지금 버전 ${VERSION} (${DAY}). 업데이트해도 기록과 설정은 그대로 남습니다.`;
    document.querySelector('footer').append(box);
    // 새 버전을 다 받아 쓸 수 있게 되면 true, 받지 못하면 false
    const ready = (w) => new Promise((ok) => {
      const see = () => { if (w.state === 'activated') ok(true); else if (w.state === 'redundant') ok(false); };
      w.addEventListener('statechange', see); see(); setTimeout(() => ok(false), 40000);
    });
    go.onclick = async () => {
      if (changed) return apply();
      if (navigator.onLine === false) return say('인터넷에 연결한 뒤 다시 눌러 주세요.');
      go.disabled = true; say('새 버전이 있는지 확인하는 중입니다.');
      try {
        const r = regd || await reg;
        await r.update();
        const w = r.installing || r.waiting;
        if (w) { say('새 버전을 받는 중입니다. 잠시 기다려 주세요.'); if (!(await ready(w))) throw Error('install'); return apply(); }
        if (changed) return apply();
        say('이미 최신 버전입니다. 방금 새 파일을 올렸다면 몇 분 뒤 다시 눌러 주세요.');
      } catch {
        say('새 버전을 받지 못했습니다. 잠시 뒤 다시 눌러 주세요.');
      }
      go.disabled = false;
    };
    try {
      if (sessionStorage.getItem('gagyebu-updated')) {
        sessionStorage.removeItem('gagyebu-updated');
        const p = document.createElement('p'); p.id = 'updated'; p.setAttribute('role', 'status'); p.textContent = `업데이트했습니다. 지금 버전은 ${VERSION}입니다.`; main.prepend(p);
      }
    } catch {}
  }
  // 맨 아래 제작자 문구
  const by = document.createElement('p');
  by.id = 'maker';
  for (const t of [`말로 쓰는 Rich 가계부 v${VERSION}`, '© 2027 odonae&my1737. All rights reserved.', 'Free | No Ads | Local Data', 'OCR: Tesseract (Apache-2.0)']) by.append(Object.assign(document.createElement('span'), { textContent: t }));
  document.querySelector('footer').append(by);

  navigator.storage?.persist?.().catch(() => {});

  // 설치 안내
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const ios = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!installed) {
    const box = document.createElement('div');
    box.id = 'install';
    box.innerHTML = '<p></p><button type="button" class="main" hidden>설치하기</button>';
    const [p, b] = box.children;
    p.textContent = ios
      ? '먼저 홈 화면에 설치한 뒤 기록하세요. Safari의 공유 버튼을 누르고 "홈 화면에 추가"를 고르면 됩니다. 설치 전에 쓴 기록은 앱으로 옮겨지지 않습니다.'
      : '홈 화면에 설치하면 앱처럼 열 수 있습니다. 브라우저 메뉴에서 "앱 설치" 또는 "홈 화면에 추가"를 고르세요.';
    document.querySelector('main').prepend(box);
    let ask;
    addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e; p.textContent = '홈 화면에 설치하면 앱처럼 열 수 있습니다.'; b.hidden = false; });
    b.onclick = () => { ask?.prompt(); ask = null; b.hidden = true; };
    addEventListener('appinstalled', () => box.remove());
  }

  // 마이크: 들은 말을 입력칸에 넣고, 저장은 사람이 확인하고 누른다
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SR) {
    // 말하기 버튼 하나를 만든다. put은 들은 말을 받을 때마다, done은 다 들었을 때 부른다.
    const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg><span></span>';
    window.gagyebuMic = (label, put, done) => {
      const mic = document.createElement('button'), msg = document.createElement('p');
      mic.type = 'button'; mic.className = 'mic'; mic.innerHTML = ICON;
      msg.className = 'mmsg'; msg.setAttribute('role', 'status'); msg.hidden = true;
      const say = (s) => { msg.textContent = s; msg.hidden = !s; };
      let rec = null;
      const show = (on) => { mic.setAttribute('aria-pressed', on); mic.lastChild.textContent = on ? '듣고 있습니다. 누르면 끝' : label; };
      const useKeyboard = '음성 인식을 쓸 수 없습니다. 입력칸을 누르고 키보드의 마이크를 써 주세요.';
      const WHY = {
        'not-allowed': '마이크 사용이 막혀 있습니다. 휴대폰 설정에서 허용하거나 키보드의 마이크를 써 주세요.',
        'no-speech': '말소리를 듣지 못했습니다. 다시 눌러 말해 주세요.',
        network: '음성 인식에는 인터넷이 필요합니다. 지금은 글자로 입력해 주세요.',
        aborted: '',
      };
      show(false);
      // 휴대폰은 말을 잠깐만 쉬어도 듣기를 끝낸다. 그때마다 다시 켜서, 정한 시간 동안 조용할 때까지 이어 듣는다
      const FIRST = 10000, QUIET = 5000, MOST = 90000;
      let said = [], now = '', last = 0, began = 0, timer = 0, heard = false, closing = false;
      // 마지막 말이 다 글자로 바뀔 시간을 잠깐 준다
      const finish = () => { if (!rec || closing) return; closing = true; const r = rec; setTimeout(() => { if (rec === r) end(); }, 1200); if (r.stop) r.stop(); else end(); };
      const end = (why) => {
        clearInterval(timer); const r = rec; rec = null; show(false); try { r?.abort(); } catch {}
        if (heard) { say(''); done(); } else say(why ?? WHY['no-speech']);
      };
      const listen = () => {
        const r = new SR(), at = Date.now(); let err = '';
        r.lang = 'ko-KR'; r.interimResults = true; r.continuous = false;
        r.onresult = (e) => { if (rec !== r) return; const t = [...e.results].map((x) => x[0].transcript).join(' ').trim(); if (!t) return; if (t !== now) last = Date.now(); now = t; heard = true; put([...said, now].join(' ')); };
        r.onerror = (e) => { err = e.error; };
        r.onend = () => {
          if (rec !== r) return;
          if (now) { said.push(now); now = ''; }
          if (closing) return end();
          if (err && err !== 'no-speech') return end(WHY[err] ?? useKeyboard);
          // 켜자마자 꺼지면 잠시 쉬었다가 다시 켠다
          rec = { abort() {} }; const wait = rec; setTimeout(() => { if (rec === wait) try { listen(); } catch { end(useKeyboard); } }, Date.now() - at < 400 ? 600 : 50);
        };
        r.start(); rec = r;
      };
      mic.onclick = () => {
        if (rec) return finish();
        closing = false; said = []; now = ''; heard = false; began = last = Date.now();
        try { listen(); } catch { rec = null; say(useKeyboard); return; }
        say('잠깐 쉬어도 계속 듣습니다. 다 말했으면 버튼을 누르세요.'); show(true);
        timer = setInterval(() => { const t = Date.now(); if (rec && (t - last > (heard ? QUIET : FIRST) || t - began > MOST)) finish(); }, 250);
      };
      const quit = () => { if (rec) { const r = rec; rec = null; clearInterval(timer); say(''); show(false); r.abort(); } };
      document.addEventListener('visibilitychange', () => document.hidden && quit());
      return { mic, msg, quit };
    };
    const main = gagyebuMic('눌러서 말하기', (t) => { $('text').value = t; $('text').dispatchEvent(new Event('input', { bubbles: true })); }, () => { if (window.gagyebuIsFind?.()) $('say').requestSubmit(); else $('add').focus(); });
    main.mic.id = 'mic'; main.msg.id = 'mmsg';
    $('say').after(main.mic, main.msg);
    document.querySelector('#help .hint').hidden = true;
    // 듣는 중에 저장하면 듣기를 끝낸다
    $('say').addEventListener('submit', main.quit, true);
  }
}
